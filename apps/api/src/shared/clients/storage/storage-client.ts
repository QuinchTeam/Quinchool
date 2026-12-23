import type { Readable } from "node:stream";

interface Storage {
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getObject(
    key: string,
  ): Promise<{ body: Readable; contentType: string } | null>;
  deleteObject(key: string): Promise<void>;
}

let storage: Storage;

export function useStorage(backend: Storage) {
  storage = backend;
}

export const putObject: Storage["putObject"] = (...args) =>
  storage.putObject(...args);
export const getObject: Storage["getObject"] = (key) => storage.getObject(key);
export const deleteObject: Storage["deleteObject"] = (key) =>
  storage.deleteObject(key);
