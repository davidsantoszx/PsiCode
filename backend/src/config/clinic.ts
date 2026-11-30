import { prisma } from "./prisma.js";

/*
 * O consultorio tem uma unica linha de configuracao,
 * sempre com este id.
 */
export const CLINIC_ID = "main";

export const DEFAULT_CLINIC_NAME = "PsiCode";

/*
 * Le as configuracoes do consultorio. Enquanto a linha
 * ainda nao existe, devolve valores padrao (as duas
 * modalidades ativas), entao o sistema funciona antes
 * de a psicologa salvar qualquer dado.
 */
export async function getClinicSettings() {
  const clinic = await prisma.clinic.findUnique({
    where: {
      id: CLINIC_ID,
    },
  });

  return {
    name: clinic?.name ?? DEFAULT_CLINIC_NAME,
    crp: clinic?.crp ?? null,
    email: clinic?.email ?? null,
    phone: clinic?.phone ?? null,
    address: clinic?.address ?? null,
    city: clinic?.city ?? null,
    description: clinic?.description ?? null,
    onlineEnabled: clinic?.onlineEnabled ?? true,
    inPersonEnabled: clinic?.inPersonEnabled ?? true,
    updatedAt: clinic?.updatedAt ?? null,
  };
}