import { useEffect, useState } from "react";
import type { CoreState, Orchestrator } from "../modules/core/index.ts";

/** Estado del orquestador como estado de React. */
export function useCoreState(orch: Orchestrator): CoreState {
  const [state, setState] = useState(orch.state);
  useEffect(() => orch.subscribe(setState), [orch]);
  return state;
}
