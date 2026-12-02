import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { prisma } from "../config/prisma.js";

const JWT_SECRET: string = process.env.JWT_SECRET ?? "";

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET nao configurado no .env");
}

export interface AuthRequest extends Request {
  user?: {
    userId: string;
    role: "PATIENT" | "PSYCHOLOGIST";
  };
}

interface TokenPayload extends JwtPayload {
  userId: string;
  role: "PATIENT" | "PSYCHOLOGIST";
  tokenVersion?: number;
}

/*
 * Valida o token e confere no banco se ele ainda vale:
 *
 * - o usuario precisa existir;
 * - a versao de sessao do token precisa ser igual a do
 *   usuario (token sem versao, de antes desta regra, conta
 *   como versao 0);
 * - o perfil (role) vem do banco, nao do token.
 */
export async function authenticateToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Token nao informado",
    });
  }

  const token: string = authHeader.substring(7);

  if (!token) {
    return res.status(401).json({
      message: "Token nao informado",
    });
  }

  let decoded: TokenPayload;

  try {
    decoded = jwt.verify(token, JWT_SECRET) as TokenPayload;
  } catch {
    return res.status(401).json({
      message: "Token invalido ou expirado",
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: {
        id: decoded.userId,
      },
      select: {
        role: true,
        tokenVersion: true,
      },
    });

    if (
      !user ||
      user.tokenVersion !== (decoded.tokenVersion ?? 0)
    ) {
      return res.status(401).json({
        message: "Sessao encerrada. Entre novamente",
      });
    }

    req.user = {
      userId: decoded.userId,
      role: user.role,
    };

    next();
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao validar a sessao",
    });
  }
}