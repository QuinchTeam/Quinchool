import {
  BadRequestException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import type { RequestHandler } from "express";

export const requestFormat: RequestHandler = (request, _response, next) => {
  const body =
    request.headers["transfer-encoding"] ||
    Number(request.headers["content-length"]) > 0;
  if (!body) return next();
  if (["GET", "HEAD", "DELETE"].includes(request.method))
    throw new BadRequestException("Send parameters in the path or query.");

  const upload =
    request.method === "PUT" && /^\/profile\/avatar\/?$/i.test(request.path);
  const expected = upload ? "multipart/form-data" : "application/json";
  if (!request.is(expected))
    throw new UnsupportedMediaTypeException("Expected " + expected + ".");
  next();
};
