import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OptionCards } from "../src/components/OptionCards.tsx";
import { ringTarget } from "../src/components/gesture-progress.ts";
import { MergedGestureSource } from "../src/modules/core/merged-gestures.ts";
import type { EyeTrackingEvent } from "../src/contracts/index.ts";
import { initialState, reduce, type CoreState, type Effect, type ReducerContext } from "../src/modules/core/state-machine.ts";
import { createGestureSource, KeyboardGestureSource } from "../src/modules/eye-tracking/index.ts";
import { MediaPipeGestureSource } from "../src/modules/eye-tracking/mediapipe-source.ts";

type Capture = NonNullable<ConstructorParameters<typeof MediaPipeGestureSource>[1]>;

function fixture() {
  const callbacks = new Map<number, VideoFrameRequestCallback>();
  const stats = { opened: 0, stopped: 0, closed: 0, inferred: 0 };
  let nextId = 0;
  let present = false;
  let blink = 0, up = 0;
  const video = {
    readyState: 2,
    srcObject: null as MediaStream | null,
    play: async () => {},
    pause: () => {},
    requestVideoFrameCallback(callback: VideoFrameRequestCallback) {
      callbacks.set(++nextId, callback);
      return nextId;
    },
    cancelVideoFrameCallback(id: number) {
      callbacks.delete(id);
    },
  };
  const stream = {
    getTracks: () => [{ stop: () => { stats.stopped++; } }],
  } as unknown as MediaStream;
  const capture: Capture = {
    createVideo: () => video as unknown as HTMLVideoElement,
    openCamera: async () => {
      stats.opened++;
      return stream;
    },
    createLandmarker: async () => ({
      detectForVideo: () => {
        stats.inferred++;
        return {
          faceLandmarks: [],
          faceBlendshapes: present
            ? [{ categories: ["eyeBlinkLeft", "eyeBlinkRight", "eyeLookUpLeft", "eyeLookUpRight"].map((categoryName, index) => ({ categoryName, score: index < 2 ? blink : up, index, displayName: "" })), headIndex: 0, headName: "" }]
            : [],
          facialTransformationMatrixes: [],
        };
      },
      close: () => { stats.closed++; },
    }),
  };

  return {
    capture, callbacks, stats, video, stream,
    showFace: (closing = 0, lookingUp = 0) => { present = true; blink = closing; up = lookingUp; },
    hideFace: () => { present = false; },
    frame(now: number, mediaTime: number) {
      const frame = callbacks.entries().next().value;
      assert.ok(frame);
      callbacks.delete(frame[0]);
      frame[1](now, { mediaTime } as VideoFrameCallbackMetadata);
    },
  };
}

test("start concurrente comparte captura y stop libera cámara, callback y modelo antes de reiniciar", async () => {
  const f = fixture();
  const source = new MediaPipeGestureSource({}, f.capture);
  const started = source.start();
  assert.equal(source.start(), started);
  await started;
  assert.equal(f.stats.opened, 1);
  assert.equal(f.callbacks.size, 1);

  const staleCallback = [...f.callbacks.values()][0]!;
  source.stop();
  source.stop();
  assert.equal(f.video.srcObject, null);
  assert.equal(f.callbacks.size, 0);
  assert.equal(f.stats.stopped, 1);
  assert.equal(f.stats.closed, 1);

  await source.start();
  staleCallback(10, { mediaTime: 1 } as VideoFrameCallbackMetadata);
  assert.equal(f.stats.inferred, 0);
  assert.equal(f.callbacks.size, 1);
  f.frame(40, 1);
  assert.equal(f.stats.inferred, 1);
  source.stop();
  assert.equal(f.stats.stopped, 2);
  assert.equal(f.stats.closed, 2);
});

test("solo infiere cuadros nuevos y deja de avisar al desuscribirse", async () => {
  const f = fixture();
  const source = new MediaPipeGestureSource({}, f.capture);
  const events: EyeTrackingEvent[] = [];
  const unsubscribe = source.subscribe((event) => events.push(event));
  let features = 0;
  const unsubscribeFeatures = source.onFeatures(() => { features++; });
  await source.start();

  f.frame(40, 1);
  f.frame(60, 1);
  f.frame(80, 2);
  assert.equal(f.stats.inferred, 2);
  assert.equal(source.getProcessedFrames(), 2);
  assert.equal(features, 2);
  assert.equal(events.length, 0);
  f.frame(540, 3);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { type: "TRACKING", status: "FACE_LOST", timestamp: events[0]?.timestamp });
  assert.ok(Math.abs(Date.now() - (events[0]?.timestamp ?? 0)) < 1000);

  unsubscribe();
  unsubscribeFeatures();
  f.showFace();
  f.frame(580, 4);
  f.frame(1080, 5);
  assert.equal(events.length, 1);
  assert.equal(features, 3);
  source.stop();
});

test("un stop desde onFeatures corta las emisiones y el bucle del cuadro actual", async () => {
  const f = fixture();
  const source = new MediaPipeGestureSource({}, f.capture);
  source.onFeatures(() => source.stop());
  source.onFeatures(() => assert.fail("Hubo diagnóstico tras stop"));
  source.subscribe(() => assert.fail("Hubo un evento tras stop"));
  await source.start();
  f.frame(40, 1);
  assert.equal(f.callbacks.size, 0);
  assert.equal(f.stats.stopped, 1);
  assert.equal(f.stats.closed, 1);
});

test("si falla la carga se libera la cámara y se puede reintentar", async () => {
  const f = fixture();
  const createLandmarker = f.capture.createLandmarker;
  f.capture.createLandmarker = async () => { throw new Error("Falló el modelo"); };
  const source = new MediaPipeGestureSource({}, f.capture);
  await assert.rejects(source.start(), /Falló el modelo/);
  assert.equal(f.stats.stopped, 1);
  assert.equal(f.video.srcObject, null);
  assert.equal(f.callbacks.size, 0);

  f.capture.createLandmarker = createLandmarker;
  await source.start();
  assert.equal(f.callbacks.size, 1);
  source.stop();
});

test("si play falla se liberan la cámara y el modelo", async () => {
  const f = fixture();
  f.video.play = async () => { throw new Error("No se pudo reproducir"); };
  const source = new MediaPipeGestureSource({}, f.capture);
  await assert.rejects(source.start(), /No se pudo reproducir/);
  assert.equal(f.stats.stopped, 1);
  assert.equal(f.stats.closed, 1);
  assert.equal(f.video.srcObject, null);
  assert.equal(f.callbacks.size, 0);
});

test("si el permiso llega después de stop, se libera el stream tardío", async () => {
  const f = fixture();
  let resolveStream!: (stream: MediaStream) => void;
  const pending = new Promise<MediaStream>((resolve) => { resolveStream = resolve; });
  f.capture.openCamera = () => pending;
  const source = new MediaPipeGestureSource({}, f.capture);
  const started = source.start();
  source.stop();
  resolveStream(f.stream);
  await started;
  assert.equal(f.stats.stopped, 1);
  assert.equal(f.video.srcObject, null);
  assert.equal(f.callbacks.size, 0);
});

test("la fábrica devuelve teclado si el navegador deniega el permiso en start", async (t) => {
  const f = fixture();
  const doc = Object.getOwnPropertyDescriptor(globalThis, "document");
  const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: f.capture.createVideo } });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { mediaDevices: { getUserMedia: async () => { throw new DOMException("Permiso denegado", "NotAllowedError"); } } },
  });
  t.after(() => {
    if (doc) Object.defineProperty(globalThis, "document", doc);
    else Reflect.deleteProperty(globalThis, "document");
    if (nav) Object.defineProperty(globalThis, "navigator", nav);
    else Reflect.deleteProperty(globalThis, "navigator");
  });
  const warning = t.mock.method(console, "warn", () => {});
  const source = await createGestureSource("mediapipe");
  assert.ok(source instanceof KeyboardGestureSource);
  assert.equal(source.kind, "keyboard");
  assert.equal(warning.mock.callCount(), 1);
  assert.equal(f.callbacks.size, 0);
});

test("los cierres de calibración quedan silenciados y se aplican los umbrales al volver al centro", async () => {
  const f = fixture();
  const source = new MediaPipeGestureSource({ thresholds: { left: -0.35, right: 0.35, up: 0.4, blink: 0.5 } }, f.capture);
  const events: EyeTrackingEvent[] = [];
  source.subscribe((event) => events.push(event));
  await source.start();

  function frames(start: number, end: number) {
    for (let now = start; now <= end; now += 40) f.frame(now, now / 1000);
  }

  f.showFace(0.4);
  frames(0, 1000);
  assert.equal(events.length, 0);
  source.setCalibrating(true);
  f.showFace(1);
  frames(1040, 2000);
  f.showFace();
  frames(2040, 2200);
  f.showFace(1);
  frames(2240, 3200);
  assert.equal(events.length, 0);
  source.setCalibrating(false, { left: -0.35, right: 0.35, up: 0.4, blink: 0.25 });
  frames(3240, 4200);
  assert.equal(events.length, 0);
  f.showFace();
  frames(4240, 4600);
  f.showFace(0.4);
  frames(4640, 5600);
  assert.equal(events.length, 1);
  assert.equal(events[0]?.type === "GESTURE" && events[0].gesture, "BLINK_LONG");
  source.stop();
});

test("la fuente pausa una sola vez por ausencia estable y exige un cierre largo para reanudar", async () => {
  const f = fixture();
  const source = new MediaPipeGestureSource({}, f.capture);
  const taskId = "eye-task";
  let state: CoreState = { ...initialState(), phase: "Executing", taskId };
  const effects: Effect[] = [];
  const context: ReducerContext = {
    now: Date.now,
    newId: (prefix) => prefix,
    quickHelp: [],
    frequent: [],
    pageSize: 2,
    resetAfterMs: 1500,
    maxTurns: 6,
    desktopEnabled: true,
  };
  source.subscribe((event) => {
    const transition = reduce(state, event.type === "GESTURE"
      ? { type: "GESTURE", event } : { type: "TRACKING", event }, context);
    state = transition.state;
    effects.push(...transition.effects);
  });
  await source.start();

  f.showFace();
  f.frame(0, 0);
  f.hideFace();
  f.frame(40, 0.04);
  f.showFace();
  f.frame(80, 0.08);
  assert.deepEqual(effects.slice(), []);

  source.setCalibrating(true);
  f.hideFace();
  f.frame(120, 0.12);
  f.frame(619, 0.619);
  assert.deepEqual(effects.slice(), []);
  f.frame(620, 0.62);
  f.frame(660, 0.66);
  assert.deepEqual(effects.slice(), [{ type: "PAUSE_TASK", taskId }]);
  state = reduce(state, {
    type: "EXECUTION",
    event: { taskId, status: "PAUSED", progress: 0.5, message: "", timestamp: Date.now() },
  }, context).state;
  f.showFace();
  f.frame(700, 0.7);
  f.frame(1200, 1.2);
  assert.equal(state.faceLost, false);
  assert.equal(state.execution?.status, "PAUSED");
  assert.deepEqual(effects.slice(), [{ type: "PAUSE_TASK", taskId }]);

  source.setCalibrating(false);
  f.frame(1240, 1.24);
  f.showFace(0.95);
  for (let now = 1280; now <= 2180; now += 40) f.frame(now, now / 1000);
  assert.deepEqual(effects.slice(), [{ type: "PAUSE_TASK", taskId }, { type: "RESUME_TASK", taskId }]);
  source.stop();
});

test("un modelo que termina de cargar después de stop también se cierra", async () => {
  const f = fixture();
  const model = await f.capture.createLandmarker();
  let resolveModel!: (value: typeof model) => void;
  const pending = new Promise<typeof model>((resolve) => { resolveModel = resolve; });
  f.capture.createLandmarker = () => pending;
  const source = new MediaPipeGestureSource({}, f.capture);
  const started = source.start();
  await Promise.resolve();
  source.stop();
  resolveModel(model);
  await started;
  assert.equal(f.stats.stopped, 1);
  assert.equal(f.stats.closed, 1);
  assert.equal(f.callbacks.size, 0);
});

test("UP con umbral 0.021 necesita 600 ms y el anillo se reinicia al ajustar en vivo", async () => {
  const f = fixture();
  const source = new MediaPipeGestureSource({}, f.capture);
  const progress: Array<[string | null, number]> = [];
  const events: string[] = [];
  const unsubscribe = source.onProgress((g, v) => progress.push([g, v]));
  source.subscribe(e => { if (e.type === "GESTURE") events.push(e.gesture); });
  await source.start();
  f.showFace(0, 0.08);
  f.frame(0, 0);
  assert.deepEqual(progress.at(-1), [null, 0]);
  const thresholds = { left: -0.35, right: 0.35, up: 0.021, blink: 0.5 };
  source.setThresholds(thresholds);
  for (let t = 50; t <= 350; t += 50) f.frame(t, t);
  assert.deepEqual(progress.at(-1), ["UP", 0.5]);
  assert.deepEqual(source.progress(390), { gesture: "UP", value: 0.5 });
  assert.deepEqual(source.progress(500), { gesture: "UP", value: 0.5 }); // 150 ms sin cuadros: el anillo sigue
  assert.deepEqual(source.progress(501), { gesture: null, value: 0 }); // 151 ms: vence
  source.setThresholds({ ...thresholds, up: 0.05 });
  assert.equal(source.getThresholds().up, 0.05);
  assert.deepEqual(source.progress(390), { gesture: null, value: 0 });
  assert.deepEqual(progress.at(-1), [null, 0]);
  for (let t = 400; t <= 950; t += 50) f.frame(t, t);
  assert.deepEqual(events, []);
  f.frame(1000, 1000);
  assert.deepEqual(progress.at(-1), ["UP", 1]);
  assert.deepEqual(events, ["UP"]);
  f.frame(1050, 1050);
  assert.deepEqual(progress.at(-1), [null, 0]);
  unsubscribe();
  const count = progress.length;
  f.frame(1100, 1100);
  assert.equal(progress.length, count);
  source.stop();
});

test("el anillo de confirmación consume el progreso real de Core y se reinicia al perder la cara", async () => {
  const f = fixture();
  const camera = new MediaPipeGestureSource({}, f.capture);
  const keyboard = {
    kind: "keyboard" as const,
    start: async () => {},
    stop: () => {},
    subscribe: () => () => {},
  };
  const core = new MergedGestureSource(camera, keyboard);
  const option = { id: "yes", kind: "SPEAK", label: "Sí", payload: { text: "Sí" }, source: "frequent" } as const;
  let confirmed = 0;
  let now = 0;

  function confirmationCard() {
    const progress = core.progress!(now);
    const ringSide = ringTarget(progress, "Confirming", "left");
    return renderToStaticMarkup(createElement(OptionCards, {
      options: [option], highlightedId: option.id, confirming: true, loading: false,
      onPick: () => {}, progress, ringSide: ringSide === "up" ? null : ringSide,
    }));
  }

  core.subscribe((event) => {
    if (event.type !== "GESTURE") return;
    assert.equal(event.gesture, "BLINK_LONG");
    assert.deepEqual(core.progress!(now), { gesture: "BLINK_LONG", value: 1 });
    assert.match(confirmationCard(), /g-BLINK_LONG done/);
    confirmed++;
  });
  await core.start();

  function frame(time: number) {
    now = time;
    f.frame(time, time / 1000);
  }

  f.showFace(1);
  for (let t = 0; t <= 400; t += 25) frame(t);
  assert.match(confirmationCard(), /g-BLINK_LONG/);
  assert.doesNotMatch(confirmationCard(), /g-BLINK_LONG done/);
  f.hideFace();
  frame(425);
  assert.deepEqual(core.progress!(now), { gesture: null, value: 0 });
  assert.doesNotMatch(confirmationCard(), /g-BLINK_LONG/);

  f.showFace(1);
  for (let t = 450; t <= 1125; t += 25) frame(t);
  assert.equal(confirmed, 0);
  frame(1150);
  assert.equal(confirmed, 1);
  frame(1175);
  assert.deepEqual(core.progress!(now), { gesture: null, value: 0 });
  core.stop();
});

test("una calibración vieja con UP 0.021 arranca con el umbral de fábrica", async (t) => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => JSON.stringify({ left: -0.35, right: 0.35, up: 0.021, blink: 0.5 }) },
  });
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });

  const f = fixture();
  const camera = new MediaPipeGestureSource({}, f.capture);
  const events: EyeTrackingEvent[] = [];
  camera.subscribe((event) => events.push(event));
  await camera.start();
  assert.equal(camera.getThresholds().up, 0.25); // fábrica (0,4) topeada en UP_MAX_THRESHOLD

  f.showFace(0, 0.08);
  for (let now = 0; now <= 800; now += 40) f.frame(now, now / 1000);
  assert.deepEqual(camera.progress(800), { gesture: null, value: 0 });
  assert.deepEqual(events, []);
  camera.stop();
});
