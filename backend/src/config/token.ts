import jwt from "jsonwebtoken";
import "./prisma.js";

const JWT_SECRET: string = process.env.JWT_SECRET ?? "";

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET nao configurado no .env");
}

/*
 * Gera o token de login (7 dias).
 *
 * O tokenVersion vai dentro do token. O middleware compara
 * com o valor do banco: quando a versao do usuario aumenta
 * (troca de senha, "encerrar outras sessoes"), todos os
 * tokens emitidos antes deixam de valer.
 */
export function signToken(user: {
  id: string;
  role: string;
  tokenVersion: number;
}) {
  return jwt.sign(
    {
      userId: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    },
    JWT_SECRET,
    {
      expiresIn: "7d",
    },
  );
}