import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-settings.css";

const API_URL = "http://localhost:5000/api";

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72;

type Account = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "PATIENT" | "PSYCHOLOGIST";
  createdAt: string;
};

type ProfileForm = {
  name: string;
  email: string;
  phone: string;
};

type PasswordForm = {
  current: string;
  next: string;
  confirm: string;
};

type Notice = {
  type: "ok" | "error";
  text: string;
};

const EMPTY_PROFILE: ProfileForm = {
  name: "",
  email: "",
  phone: "",
};

const EMPTY_PASSWORD: PasswordForm = {
  current: "",
  next: "",
  confirm: "",
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(date));
}

function toProfileForm(account: Account): ProfileForm {
  return {
    name: account.name,
    email: account.email,
    phone: account.phone ?? "",
  };
}

/*
 * Mantem o nome e o e-mail do localStorage em dia, porque a
 * sidebar (e outras telas) leem o usuario de la.
 */
function syncStoredUser(account: Account) {
  try {
    const stored = JSON.parse(
      localStorage.getItem("psicode_user") || "{}",
    );

    localStorage.setItem(
      "psicode_user",
      JSON.stringify({
        ...stored,
        name: account.name,
        email: account.email,
      }),
    );
  } catch {
    localStorage.setItem(
      "psicode_user",
      JSON.stringify({
        id: account.id,
        name: account.name,
        email: account.email,
        role: account.role,
      }),
    );
  }
}

/*
 * Quando a versao da sessao muda (troca de senha, encerrar
 * outras sessoes), a API devolve um token novo. Sem guarda-lo,
 * este aparelho tambem seria deslogado.
 */
function storeNewToken(data: unknown) {
  const token = (data as { token?: unknown } | null)?.token;

  if (typeof token === "string" && token) {
    localStorage.setItem("psicode_token", token);
  }
}

function PsychologistSettings() {
  const navigate = useNavigate();

  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [profile, setProfile] =
    useState<ProfileForm>(EMPTY_PROFILE);

  const [emailPassword, setEmailPassword] = useState("");

  const [passwords, setPasswords] =
    useState<PasswordForm>(EMPTY_PASSWORD);

  const [showPasswords, setShowPasswords] = useState(false);

  const [profileNotice, setProfileNotice] =
    useState<Notice | null>(null);

  const [passwordNotice, setPasswordNotice] =
    useState<Notice | null>(null);

  const [sessionNotice, setSessionNotice] =
    useState<Notice | null>(null);

  const [saving, setSaving] = useState<
    "PROFILE" | "PASSWORD" | "SESSIONS" | null
  >(null);

  useEffect(() => {
    loadAccount();
  }, []);

  function clearSessionAndGoToLogin() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");
    navigate("/login");
  }

  /*
   * Chamada autenticada. Em sessao expirada, volta ao login.
   * Senha incorreta chega como 403 e excesso de tentativas
   * como 429, entao nenhum dos dois desloga.
   */
  async function request(
    path: string,
    method: "GET" | "PATCH" | "PUT" | "POST" = "GET",
    body?: unknown,
  ) {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      throw new Error("Sessão expirada");
    }

    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (response.status === 401) {
      clearSessionAndGoToLogin();
      throw new Error("Sessão expirada");
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.message || "Erro na requisição");
    }

    return data;
  }

  async function loadAccount() {
    try {
      setLoading(true);
      setLoadError("");

      const data: Account = await request("/account");

      setAccount(data);
      setProfile(toProfileForm(data));
    } catch (error) {
      console.error(error);

      setLoadError(
        "Não foi possível carregar a conta. Verifique se o backend foi atualizado e reiniciado.",
      );
    } finally {
      setLoading(false);
    }
  }

  const emailChanged =
    account !== null &&
    profile.email.trim().toLowerCase() !==
      account.email.toLowerCase();

  async function saveProfile(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!account) {
      return;
    }

    if (profile.name.trim().length < 2) {
      setProfileNotice({
        type: "error",
        text: "Informe o seu nome.",
      });

      return;
    }

    if (emailChanged && !emailPassword) {
      setProfileNotice({
        type: "error",
        text: "Informe a senha atual para alterar o e-mail.",
      });

      return;
    }

    try {
      setSaving("PROFILE");
      setProfileNotice(null);

      const payload: Record<string, string> = {
        name: profile.name,
        email: profile.email,
        phone: profile.phone,
      };

      if (emailChanged) {
        payload.currentPassword = emailPassword;
      }

      const updated: Account = await request(
        "/account",
        "PATCH",
        payload,
      );

      syncStoredUser(updated);

      setAccount(updated);
      setProfile(toProfileForm(updated));
      setEmailPassword("");

      setProfileNotice({
        type: "ok",
        text: "Perfil atualizado.",
      });
    } catch (error) {
      setProfileNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Erro ao salvar o perfil.",
      });
    } finally {
      setSaving(null);
    }
  }

  async function savePassword(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!passwords.current) {
      setPasswordNotice({
        type: "error",
        text: "Informe a senha atual.",
      });

      return;
    }

    if (
      passwords.next.length < MIN_PASSWORD ||
      passwords.next.length > MAX_PASSWORD
    ) {
      setPasswordNotice({
        type: "error",
        text: `A nova senha deve ter entre ${MIN_PASSWORD} e ${MAX_PASSWORD} caracteres.`,
      });

      return;
    }

    if (passwords.next === passwords.current) {
      setPasswordNotice({
        type: "error",
        text: "A nova senha deve ser diferente da atual.",
      });

      return;
    }

    if (passwords.next !== passwords.confirm) {
      setPasswordNotice({
        type: "error",
        text: "A confirmação não é igual à nova senha.",
      });

      return;
    }

    try {
      setSaving("PASSWORD");
      setPasswordNotice(null);

      const data = await request("/account/password", "PUT", {
        currentPassword: passwords.current,
        newPassword: passwords.next,
      });

      storeNewToken(data);

      setPasswords(EMPTY_PASSWORD);

      setPasswordNotice({
        type: "ok",
        text: "Senha alterada. As sessões em outros aparelhos foram encerradas.",
      });
    } catch (error) {
      setPasswordNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Erro ao alterar a senha.",
      });
    } finally {
      setSaving(null);
    }
  }

  async function logoutOtherSessions() {
    const confirmed = window.confirm(
      "Encerrar a sessão em todos os outros aparelhos? Este aparelho continua conectado.",
    );

    if (!confirmed) {
      return;
    }

    try {
      setSaving("SESSIONS");
      setSessionNotice(null);

      const data = await request("/account/logout-all", "POST");

      storeNewToken(data);

      setSessionNotice({
        type: "ok",
        text: "As sessões em outros aparelhos foram encerradas.",
      });
    } catch (error) {
      setSessionNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Erro ao encerrar as sessões.",
      });
    } finally {
      setSaving(null);
    }
  }

  function logout() {
    clearSessionAndGoToLogin();
  }

  function renderNotice(notice: Notice | null) {
    if (!notice) {
      return null;
    }

    return (
      <div
        className={`psychologist-message ${
          notice.type === "error" ? "settings-error" : ""
        }`}
        role={notice.type === "error" ? "alert" : "status"}
      >
        {notice.text}
      </div>
    );
  }

  function renderBody() {
    if (loading) {
      return (
        <section className="psychologist-panel">
          <div className="psychologist-empty">
            Carregando conta...
          </div>
        </section>
      );
    }

    if (loadError || !account) {
      return (
        <div className="psychologist-message settings-error">
          {loadError || "Conta não encontrada."}
        </div>
      );
    }

    return (
      <>
        <section className="psychologist-panel">
          <div className="psychologist-panel-header">
            <div>
              <span>Conta</span>

              <h2>Perfil</h2>
            </div>
          </div>

          <form className="settings-form" onSubmit={saveProfile}>
            <label className="settings-field wide">
              <span>Nome *</span>

              <input
                type="text"
                maxLength={120}
                autoComplete="name"
                value={profile.name}
                onChange={(event) =>
                  setProfile({
                    ...profile,
                    name: event.target.value,
                  })
                }
              />
            </label>

            <label className="settings-field">
              <span>E-mail (login) *</span>

              <input
                type="email"
                maxLength={120}
                autoComplete="email"
                value={profile.email}
                onChange={(event) =>
                  setProfile({
                    ...profile,
                    email: event.target.value,
                  })
                }
              />
            </label>

            <label className="settings-field">
              <span>Telefone</span>

              <input
                type="tel"
                maxLength={30}
                autoComplete="tel"
                value={profile.phone}
                onChange={(event) =>
                  setProfile({
                    ...profile,
                    phone: event.target.value,
                  })
                }
              />
            </label>

            {emailChanged && (
              <label className="settings-field wide">
                <span>Senha atual (necessária para trocar o e-mail) *</span>

                <small>
                  O e-mail é o seu login. Depois de salvar, use o
                  novo e-mail para entrar.
                </small>

                <input
                  type="password"
                  autoComplete="current-password"
                  value={emailPassword}
                  onChange={(event) =>
                    setEmailPassword(event.target.value)
                  }
                />
              </label>
            )}

            <div className="settings-feedback wide">
              {renderNotice(profileNotice)}
            </div>

            <div className="settings-actions wide">
              <button
                type="submit"
                className="psychologist-primary-button"
                disabled={saving === "PROFILE"}
              >
                {saving === "PROFILE"
                  ? "Salvando..."
                  : "Salvar perfil"}
              </button>
            </div>
          </form>
        </section>

        <section className="psychologist-panel">
          <div className="psychologist-panel-header">
            <div>
              <span>Segurança</span>

              <h2>Alterar senha</h2>
            </div>
          </div>

          <form className="settings-form" onSubmit={savePassword}>
            <label className="settings-field wide">
              <span>Senha atual *</span>

              <input
                type={showPasswords ? "text" : "password"}
                autoComplete="current-password"
                value={passwords.current}
                onChange={(event) =>
                  setPasswords({
                    ...passwords,
                    current: event.target.value,
                  })
                }
              />
            </label>

            <label className="settings-field">
              <span>Nova senha *</span>

              <small>
                De {MIN_PASSWORD} a {MAX_PASSWORD} caracteres.
              </small>

              <input
                type={showPasswords ? "text" : "password"}
                autoComplete="new-password"
                value={passwords.next}
                onChange={(event) =>
                  setPasswords({
                    ...passwords,
                    next: event.target.value,
                  })
                }
              />
            </label>

            <label className="settings-field">
              <span>Confirmar nova senha *</span>

              <input
                type={showPasswords ? "text" : "password"}
                autoComplete="new-password"
                value={passwords.confirm}
                onChange={(event) =>
                  setPasswords({
                    ...passwords,
                    confirm: event.target.value,
                  })
                }
              />
            </label>

            <label className="settings-check wide">
              <input
                type="checkbox"
                checked={showPasswords}
                onChange={(event) =>
                  setShowPasswords(event.target.checked)
                }
              />

              Mostrar senhas
            </label>

            <div className="settings-feedback wide">
              {renderNotice(passwordNotice)}
            </div>

            <div className="settings-actions wide">
              <button
                type="submit"
                className="psychologist-primary-button"
                disabled={saving === "PASSWORD"}
              >
                {saving === "PASSWORD"
                  ? "Alterando..."
                  : "Alterar senha"}
              </button>
            </div>
          </form>
        </section>

        <section className="psychologist-panel">
          <div className="psychologist-panel-header">
            <div>
              <span>Sistema</span>

              <h2>Consultório e sessão</h2>
            </div>
          </div>

          <div className="settings-about">
            <p>
              Conta criada em{" "}
              <strong>{formatDate(account.createdAt)}</strong>.
            </p>

            <p>
              CRP, endereço, serviços, modalidades e horários de
              atendimento ficam na tela Consultório.
            </p>

            <p>
              Entrou em um computador emprestado ou perdeu um
              aparelho? Encerre as sessões abertas em todos os
              outros aparelhos. Este continua conectado.
            </p>

            {renderNotice(sessionNotice)}

            <div className="settings-about-actions">
              <button
                type="button"
                className="settings-link-button"
                onClick={() =>
                  navigate("/psicologa/consultorio")
                }
              >
                Ir para Consultório
              </button>

              <button
                type="button"
                className="settings-link-button"
                disabled={saving === "SESSIONS"}
                onClick={logoutOtherSessions}
              >
                {saving === "SESSIONS"
                  ? "Encerrando..."
                  : "Encerrar sessões em outros aparelhos"}
              </button>

              <button
                type="button"
                className="settings-link-button danger"
                onClick={logout}
              >
                Encerrar sessão
              </button>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Conta</span>

            <h1>Configurações</h1>

            <p>Seus dados de acesso e a segurança da conta.</p>
          </div>
        </header>

        {renderBody()}
      </section>
    </main>
  );
}

export default PsychologistSettings;