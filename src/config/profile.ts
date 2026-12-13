import type { UserProfile } from "../contracts/index.ts";

// Perfil de la demo. En el producto real lo edita la familia.
// El LLM solo puede usar lo que está acá y lo que se dijo en la conversación.
export const DEMO_PROFILE: UserProfile = {
  name: "Juan",
  likes: ["las milanesas", "Racing", "el mate amargo", "las series policiales", "el rock nacional"],
  dislikes: ["el puré", "el calor", "que le hablen como a un chico"],
  people: ["Laura (pareja)", "Sofi (hija, 12 años)", "Toto (perro)"],
  speakingStyle: "voseo rioplatense, frases cortas, humor seco, dice 'che' y 'dale'",
  routine: "kinesiólogo martes y jueves a la mañana",
};
