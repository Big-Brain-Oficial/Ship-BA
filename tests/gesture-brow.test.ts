import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { MediaPipeGestureSource, featuresFromBlendshapes } from "../src/modules/eye-tracking/mediapipe-source.ts";
import type { CalibFeatures } from "../src/modules/eye-tracking/calibration.ts";

type Capture = NonNullable<ConstructorParameters<typeof MediaPipeGestureSource>[1]>;

const THRESHOLDS = { left: -0.35, right: 0.35, up: 0.3, blink: 0.5 };

/** localStorage en memoria para upSource (y sin umbrales guardados). */
function memoryStorage(t: TestContext, initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  return { setUp: (u: "gaze" | "brow") => store.set("hco.upSource.v1", u) };
}

/** Cámara falsa: la cara siempre está; se eligen mirada arriba y cejas. */
function fixture() {
  const callbacks = new Map<number, VideoFrameRequestCallback>();
  let nextId = 0;
  let gazeUp = 0;
  let brow = 0;
  const video = {
    readyState: 2,
    srcObject: null as MediaStream | null,
    play: async () => {},
    pause: () => {},
    requestVideoFrameCallback(cb: VideoFrameRequestCallback) {
      callbacks.set(++nextId, cb);
      return nextId;
    },
    cancelVideoFrameCallback(id: number) {
      callbacks.delete(id);
    },
  };
  const scores = (): Record<string, number> => ({ eyeLookUpLeft: gazeUp, eyeLookUpRight: gazeUp, browInnerUp: brow });
  const capture: Capture = {
    createVideo: () => video as unknown as HTMLVideoElement,
    openCamera: async () => ({ getTracks: () => [{ stop: () => {} }] }) as unknown as MediaStream,
    createLandmarker: async () => ({
      detectForVideo: () => ({
        faceLandmarks: [],
        faceBlendshapes: [
          {
            categories: Object.entries(scores()).map(([categoryName, score], index) => ({ categoryName, score, index, displayName: "" })),
            headIndex: 0,
            headName: "",
          },
        ],
        facialTransformationMatrixes: [],
      }),
      close: () => {},
    }),
  };
  let now = 0;
  return {
    capture,
    pose(p: { gazeUp?: number; brow?: number }) {
      gazeUp = p.gazeUp ?? 0;
      brow = p.brow ?? 0;
    },
    /** Avanza `ms` a 50 ms por cuadro. */
    run(ms: number) {
      for (const end = now + ms; now < end; ) {
        now += 50;
        const frame = callbacks.entries().next().value;
        assert.ok(frame);
        callbacks.delete(frame[0]);
        frame[1](now, { mediaTime: now / 1000 } as VideoFrameCallbackMetadata);
      }
    },
  };
}

async function setup(t: TestContext, up: "gaze" | "brow") {
  const storage = memoryStorage(t, { "hco.upSource.v1": up });
  const f = fixture();
  const source = new MediaPipeGestureSource({ thresholds: THRESHOLDS }, f.capture);
  const gestures: string[] = [];
  source.subscribe((e) => {
    if (e.type === "GESTURE") gestures.push(e.gesture);
  });
  await source.start();
  f.run(200); // centro
  t.after(() => source.stop());
  return { f, source, gestures, storage };
}

/** Sostener una pose 1 s (alcanza para 600 ms con el suavizado) y volver al centro. */
function hold(f: ReturnType<typeof fixture>, p: { gazeUp?: number; brow?: number }) {
  f.pose(p);
  f.run(1000);
  f.pose({});
  f.run(1200);
}

test("featuresFromBlendshapes manda browInnerUp aparte y up sigue siendo la mirada", () => {
  const f = featuresFromBlendshapes({ eyeLookUpLeft: 0.2, eyeLookUpRight: 0.4, browInnerUp: 0.7 }, true);
  assert.equal(f.brow, 0.7);
  assert.ok(Math.abs(f.up - 0.3) < 1e-9);
});

test('con "brow": subir las cejas emite UP y mirar arriba no', async (t) => {
  const { f, gestures, source } = await setup(t, "brow");
  assert.equal(source.getUpSource(), "brow");
  hold(f, { gazeUp: 0.8 });
  assert.deepEqual(gestures, []);
  hold(f, { brow: 0.8 });
  assert.deepEqual(gestures, ["UP"]);
});

test('con "gaze": mirar arriba emite UP y subir las cejas no', async (t) => {
  const { f, gestures } = await setup(t, "gaze");
  hold(f, { brow: 0.8 });
  assert.deepEqual(gestures, []);
  hold(f, { gazeUp: 0.8 });
  assert.deepEqual(gestures, ["UP"]);
});

test("onFeatures manda la mirada en up y las cejas en brow, también en modo cejas", async (t) => {
  const { f, source } = await setup(t, "brow");
  let last: CalibFeatures | null = null;
  source.onFeatures((x) => (last = x));
  f.pose({ gazeUp: 0.6, brow: 0.1 });
  f.run(1000);
  const seen = last as CalibFeatures | null;
  assert.ok(seen && typeof seen.brow === "number");
  assert.ok(seen.up > 0.55, `up ${seen.up}`);
  assert.ok(seen.brow < 0.15, `brow ${seen.brow}`);
});

test("cambia de mirada a cejas al terminar de calibrar, sin recargar", async (t) => {
  const { f, gestures, source, storage } = await setup(t, "gaze");
  storage.setUp("brow"); // lo guarda la pantalla de calibración
  hold(f, { brow: 0.8 });
  assert.deepEqual(gestures, [], "sin setThresholds todavía usa la mirada");
  source.setThresholds(THRESHOLDS);
  assert.equal(source.getUpSource(), "brow");
  hold(f, { brow: 0.8 });
  assert.deepEqual(gestures, ["UP"]);
  storage.setUp("gaze");
  source.setCalibrating(true);
  source.setCalibrating(false, THRESHOLDS);
  assert.equal(source.getUpSource(), "gaze");
  f.run(200);
  hold(f, { brow: 0.8 });
  assert.deepEqual(gestures, ["UP"]);
  hold(f, { gazeUp: 0.8 });
  assert.deepEqual(gestures, ["UP", "UP"]);
});
