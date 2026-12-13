import { QUICK_HELP } from "../modules/communication/index.ts";

/** Botones de ayuda rápida: siempre visibles, para el cuidador (clic) y por mirada (↑ desde Escuchando). */
export function QuickHelpBar({ onPick }: { onPick: (id: string) => void }) {
  return (
    <nav className="quickhelp" aria-label="Ayuda rápida">
      <span className="qh-title">Ayuda rápida · anda sin internet</span>
      {QUICK_HELP.map((o) => (
        <button key={o.id} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </nav>
  );
}
