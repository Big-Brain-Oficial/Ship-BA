// Módulo C · SOLO SERVIDOR · Rastreo de acciones (JSONL). Dueño: Integrante 3.
// Cada tarea terminada deja una línea. El motor de elección lee esto para saber qué repite la persona.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ActionHistoryEntry } from "../choice-engine.ts";

export interface HistoryStore {
  read(): ActionHistoryEntry[];
  append(entry: ActionHistoryEntry): void;
}

export class JsonlHistoryStore implements HistoryStore {
  constructor(private file: string) {}

  read(): ActionHistoryEntry[] {
    if (!existsSync(this.file)) return [];
    return readFileSync(this.file, "utf8")
      .split("\n")
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as ActionHistoryEntry];
        } catch {
          return [];
        }
      });
  }

  append(entry: ActionHistoryEntry): void {
    mkdirSync(dirname(this.file), { recursive: true });
    appendFileSync(this.file, JSON.stringify(entry) + "\n");
  }
}

export class InMemoryHistoryStore implements HistoryStore {
  constructor(public entries: ActionHistoryEntry[] = []) {}
  read(): ActionHistoryEntry[] {
    return [...this.entries];
  }
  append(entry: ActionHistoryEntry): void {
    this.entries.push(entry);
  }
}
