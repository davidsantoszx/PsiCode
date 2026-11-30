import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

const API_URL = "http://localhost:5000/api";

const MAX_TEXT_LENGTH = 10000;

export type EditorTarget = {
  appointmentId: string;
  patientName: string;
  date: string;
  serviceName: string;
  duration: number;
  modality: "ONLINE" | "IN_PERSON";
};

type Props = {
  target: EditorTarget;
  onClose: () => void;
  onSaved: () => void;
};

type Fields = {
  complaint: string;
  summary: string;
  evolution: string;
  plan: string;
};

const EMPTY_FIELDS: Fields = {
  complaint: "",
  summary: "",
  evolution: "",
  plan: "",
};

const FIELD_CONFIG: {
  key: keyof Fields;
  label: string;
  hint: string;
  rows: number;
  required?: boolean;
}[] = [
  {
    key: "complaint",
    label: "Queixa / demanda principal",
    hint: "O que o paciente trouxe para esta sessão.",
    rows: 3,
  },
  {
    key: "summary",
    label: "Registro da sessão",
    hint: "Descrição do que foi trabalhado e observado.",
    rows: 8,
    required: true,
  },
  {
    key: "evolution",
    label: "Evolução",
    hint: "Progresso em relação às sessões anteriores.",
    rows: 4,
  },
  {
    key: "plan",
    label: "Plano e próximos passos",
    hint: "Condutas, tarefas e pontos para a próxima sessão.",
    rows: 3,
  },
];

function formatDateTime(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

function SessionRecordEditor({
  target,
  onClose,
  onSaved,
}: Props) {
  const navigate = useNavigate();

  const [fields, setFields] =
    useState<Fields>(EMPTY_FIELDS);

  /*
   * Copia do que esta salvo no servidor. Serve para saber
   * se existem alteracoes nao salvas.
   */
  const [original, setOriginal] =
    useState<Fields>(EMPTY_FIELDS);

  const [loadingRecord, setLoadingRecord] =
    useState(true);

  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const dirty =
    fields.complaint !== original.complaint ||
    fields.summary !== original.summary ||
    fields.evolution !== original.evolution ||
    fields.plan !== original.plan;

  useEffect(() => {
    loadRecord();
  }, [target.appointmentId]);

  /*
   * ESC fecha o formulario, pedindo confirmacao quando
   * ha texto nao salvo.
   */
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        requestClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener(
        "keydown",
        handleKeyDown,
      );
    };
  });

  function requestClose() {
    if (
      dirty &&
      !window.confirm(
        "Existem alterações não salvas. Deseja descartá-las?",
      )
    ) {
      return;
    }

    onClose();
  }

  function clearSessionAndGoToLogin() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");
    navigate("/login");
  }

  async function loadRecord() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setLoadingRecord(true);
      setLoadFailed(false);
      setError("");

      const response = await fetch(
        `${API_URL}/clinical/sessions/${target.appointmentId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (response.status === 401) {
        clearSessionAndGoToLogin();
        return;
      }

      /*
       * 404 significa que a sessao ainda nao foi registrada:
       * o formulario comeca vazio.
       */
      if (response.status === 404) {
        return;
      }

      if (!response.ok) {
        throw new Error("Erro ao buscar registro");
      }

      const data = await response.json();

      const loaded: Fields = {
        complaint: data.complaint ?? "",
        summary: data.summary ?? "",
        evolution: data.evolution ?? "",
        plan: data.plan ?? "",
      };

      setFields(loaded);
      setOriginal(loaded);
    } catch (loadError) {
      console.error(loadError);

      setLoadFailed(true);

      setError(
        "Não foi possível carregar o registro desta sessão. Feche e tente novamente.",
      );
    } finally {
      setLoadingRecord(false);
    }
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!fields.summary.trim()) {
      setError("O registro da sessão é obrigatório.");
      return;
    }

    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setSaving(true);
      setError("");

      const response = await fetch(
        `${API_URL}/clinical/sessions/${target.appointmentId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(fields),
        },
      );

      if (response.status === 401) {
        clearSessionAndGoToLogin();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Erro ao salvar registro",
        );
      }

      onSaved();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Erro ao salvar registro",
      );
    } finally {
      setSaving(false);
    }
  }

  const blocked = loadingRecord || loadFailed || saving;

  return (
    <div className="clinical-backdrop">
      <div
        className="clinical-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Registro da sessão"
      >
        <header className="clinical-modal-header">
          <div>
            <span>Registro da sessão</span>

            <h2>{target.patientName}</h2>

            <p>
              {formatDateTime(target.date)} ·{" "}
              {target.serviceName} ({target.duration} min) ·{" "}
              {target.modality === "ONLINE"
                ? "Online"
                : "Presencial"}
            </p>
          </div>

          <button
            type="button"
            className="clinical-modal-close"
            onClick={requestClose}
            aria-label="Fechar"
          >
            ✕
          </button>
        </header>

        <form
          className="clinical-form"
          onSubmit={handleSubmit}
        >
          <div className="clinical-modal-body">
            {loadingRecord ? (
              <div className="psychologist-empty">
                Carregando registro...
              </div>
            ) : (
              FIELD_CONFIG.map((field) => (
                <label
                  key={field.key}
                  className="clinical-field"
                >
                  <span>
                    {field.label}
                    {field.required && " *"}
                  </span>

                  <small>{field.hint}</small>

                  <textarea
                    rows={field.rows}
                    maxLength={MAX_TEXT_LENGTH}
                    value={fields[field.key]}
                    disabled={blocked}
                    onChange={(event) =>
                      setFields((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }))
                    }
                  />
                </label>
              ))
            )}
          </div>

          <footer className="clinical-modal-footer">
            <p className="clinical-form-error">{error}</p>

            <button
              type="button"
              className="clinical-secondary-button"
              onClick={requestClose}
            >
              Cancelar
            </button>

            <button
              type="submit"
              className="psychologist-primary-button"
              disabled={blocked}
            >
              {saving ? "Salvando..." : "Salvar registro"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

export default SessionRecordEditor;