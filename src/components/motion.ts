// Módulo D · Movimiento con GSAP. Corto (200–300 ms), sin rebotes, y nada con prefers-reduced-motion.
// Al terminar se limpian los estilos en línea: el CSS vuelve a mandar (estados activo/confirmando).
import { useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";

export const DURATION = 0.26;
export const EASE = "power2.out";

export function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Hacia dónde entra una pantalla nueva: los módulos entran desde su lado, el inicio desde el opuesto. */
export type EnterFrom = "left" | "right" | "below";

const OFFSET = 28;

/** Entrada de una pantalla del escenario cada vez que cambia `key`. */
export function useSceneEnter(ref: RefObject<HTMLElement | null>, key: string, from: EnterFrom): void {
  const first = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current?.firstElementChild as HTMLElement | null;
    // La primera pantalla no se anima: la portada ya hizo la entrada.
    if (first.current) {
      first.current = false;
      return;
    }
    if (!el || reducedMotion()) return;
    const x = from === "left" ? -OFFSET : from === "right" ? OFFSET : 0;
    const y = from === "below" ? 12 : 0;
    const tween = gsap.fromTo(
      el,
      { autoAlpha: 0, x, y },
      { autoAlpha: 1, x: 0, y: 0, duration: DURATION, ease: EASE, clearProps: "opacity,visibility,transform" },
    );
    return () => {
      tween.kill();
      gsap.set(el, { clearProps: "opacity,visibility,transform" });
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Entrada de tarjetas: suben un poco y aparecen, una detrás de otra. */
export function useCardsEnter(ref: RefObject<HTMLElement | null>, key: string): void {
  useLayoutEffect(() => {
    const cards = ref.current?.querySelectorAll<HTMLElement>(".card");
    if (!cards?.length || reducedMotion()) return;
    const tween = gsap.fromTo(
      cards,
      { autoAlpha: 0, y: 16 },
      { autoAlpha: 1, y: 0, duration: DURATION, ease: EASE, stagger: 0.06, clearProps: "opacity,visibility,transform" },
    );
    return () => {
      tween.kill();
      gsap.set(cards, { clearProps: "opacity,visibility,transform" });
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Anillo del gesto: aparece suave y, al completarse, el trazo se engrosa un instante. */
export function useRingMotion(ref: RefObject<SVGSVGElement | null>, gesture: string | null, done: boolean): void {
  useLayoutEffect(() => {
    if (!ref.current || !gesture || reducedMotion()) return;
    const tween = gsap.fromTo(ref.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, ease: EASE, clearProps: "opacity,visibility" });
    return () => {
      tween.kill();
    };
  }, [gesture]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const fill = ref.current?.querySelector<SVGRectElement>(".gp-fill");
    if (!fill || !done || reducedMotion()) return;
    const tween = gsap.fromTo(
      fill,
      { strokeWidth: "+=0" },
      { strokeWidth: "+=4", duration: 0.12, ease: EASE, yoyo: true, repeat: 1, clearProps: "strokeWidth" },
    );
    return () => {
      tween.kill();
      gsap.set(fill, { clearProps: "strokeWidth" });
    };
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
}
