import { createRoot } from "react-dom/client";
import { App } from "./components/App.tsx";
import { createRuntime } from "./modules/core/runtime.ts";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
createRuntime()
  .then((rt) => root.render(<App runtime={rt} />))
  .catch((err: Error) => root.render(<pre className="fatal">No arrancó: {err.message}</pre>));
