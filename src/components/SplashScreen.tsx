// Módulo D · Portada del pitch (solo con ?demo). Se va con cualquier gesto, tecla o clic.
// El gesto o la tecla que la cierra no llega a la máquina de estados (App pone ignoreGestures
// mientras se ve, y la tecla se frena acá en captura): después queda Escuchando, sin efectos.
import { useEffect } from "react";
import type { GestureSource } from "../contracts/index.ts";

export function SplashScreen({ gestures, onDismiss }: { gestures: GestureSource; onDismiss: () => void }) {
  useEffect(() => {
    const offGesture = gestures.subscribe((e) => {
      if (e.type === "GESTURE") onDismiss();
    });
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      // Captura en window: corre antes que el teclado de respaldo y que los atajos H y C.
      e.preventDefault();
      e.stopImmediatePropagation();
      onDismiss();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => {
      offGesture();
      window.removeEventListener("keydown", onKey, { capture: true });
    };
  }, [gestures, onDismiss]);

  return (
    <div className="splash" role="dialog" aria-label="Hablar con los ojos" onClick={onDismiss}>
      <h1>Hablar con los ojos</h1>
      <p>
        Con un comunicador por mirada: <b>8 a 10</b> palabras por minuto.
        <br />
        Hablando: <b>más de 150</b>.
      </p>
    </div>
  );
}
