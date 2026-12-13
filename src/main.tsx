import { createRoot } from "react-dom/client";
import { App } from "./components/App.tsx";
import { createRuntime } from "./modules/core/runtime.ts";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
createRuntime()
  .then((rt) => {
    // Solo en desarrollo: deja manejar la app desde la consola o un script (capturas, pruebas).
    if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) (window as unknown as { __hco: typeof rt }).__hco = rt;
    root.render(<App runtime={rt} />);
  })
  .catch((err: Error) => root.render(<pre className="fatal">No arrancó: {err.message}</pre>));
