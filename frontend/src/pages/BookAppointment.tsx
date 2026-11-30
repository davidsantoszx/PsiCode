import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "../styles/booking.css";

const API_URL = "http://localhost:5000/api";

type Service = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  duration: number;
};

type Modality = "ONLINE" | "IN_PERSON";

type ClinicPublic = {
  name: string;
  address: string | null;
  city: string | null;
  onlineEnabled: boolean;
  inPersonEnabled: boolean;
};

function BookAppointment() {
  const navigate = useNavigate();

  const [services, setServices] = useState<Service[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [modality, setModality] = useState<Modality>("ONLINE");

  /*
   * Se a busca falhar, mantem as duas modalidades: o backend
   * continua validando a escolha na hora de agendar.
   */
  const [clinic, setClinic] = useState<ClinicPublic>({
    name: "",
    address: null,
    city: null,
    onlineEnabled: true,
    inPersonEnabled: true,
  });

  const [availableTimes, setAvailableTimes] = useState<string[]>(
    [],
  );

  const [loading, setLoading] = useState(true);
  const [loadingTimes, setLoadingTimes] = useState(false);
  const [booking, setBooking] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function loadServices() {
      try {
        const response = await fetch(
          `${API_URL}/services`,
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || "Erro ao buscar servicos",
          );
        }

        setServices(data);
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Erro ao carregar servicos",
        );
      } finally {
        setLoading(false);
      }
    }

    async function loadClinic() {
      try {
        const response = await fetch(
          `${API_URL}/clinic/public`,
        );

        if (!response.ok) {
          return;
        }

        const data: ClinicPublic = await response.json();

        setClinic(data);

        /*
         * Se a modalidade padrao estiver desativada,
         * seleciona a que esta disponivel.
         */
        if (!data.onlineEnabled && data.inPersonEnabled) {
          setModality("IN_PERSON");
        }
      } catch (error) {
        console.error(error);
      }
    }

    loadServices();
    loadClinic();
  }, []);

  useEffect(() => {
    async function loadAvailableTimes() {
      if (!date || !serviceId) {
        setAvailableTimes([]);
        setTime("");
        return;
      }

      setLoadingTimes(true);
      setMessage("");
      setTime("");

      try {
        const response = await fetch(
          `${API_URL}/availability?date=${date}&serviceId=${serviceId}`,
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message ||
              "Erro ao buscar horarios disponiveis",
          );
        }

        setAvailableTimes(data.slots || []);
      } catch (error) {
        setAvailableTimes([]);

        setMessage(
          error instanceof Error
            ? error.message
            : "Erro ao carregar horarios",
        );
      } finally {
        setLoadingTimes(false);
      }
    }

    loadAvailableTimes();
  }, [date, serviceId]);

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setMessage("");

    const token =
      localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    setBooking(true);

    try {
      const appointmentDate = `${date}T${time}:00`;

      const response = await fetch(
        `${API_URL}/appointments`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            serviceId,
            date: appointmentDate,
            modality,
          }),
        },
      );

      const data = await response.json();

      if (response.status === 401) {
        localStorage.removeItem("psicode_token");
        localStorage.removeItem("psicode_user");
        navigate("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(
          data.message ||
            "Erro ao agendar consulta",
        );
      }

      /*
       * O horario ficou reservado. O proximo passo e o
       * pagamento, que confirma a consulta.
       */
      navigate(
        `/dashboard/pagamento/${data.appointment.id}`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Erro ao agendar consulta",
      );
    } finally {
      setBooking(false);
    }
  }

  function isDateAllowed(selectedDate: string) {
    if (!selectedDate) {
      return false;
    }

    const day = new Date(
      `${selectedDate}T00:00:00`,
    ).getDay();

    return day >= 2 && day <= 5;
  }

  function handleDateChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const selectedDate = event.target.value;

    setDate(selectedDate);
    setTime("");
    setAvailableTimes([]);
    setMessage("");

    if (
      selectedDate &&
      !isDateAllowed(selectedDate)
    ) {
      setMessage(
        "Os atendimentos acontecem somente de terca a sexta.",
      );
    }
  }

  function formatTime(time: string) {
    return time;
  }

  const selectedService = services.find(
    (service) => service.id === serviceId,
  );

  const today = new Date();
  const minimumDate = `${today.getFullYear()}-${String(
    today.getMonth() + 1,
  ).padStart(2, "0")}-${String(
    today.getDate(),
  ).padStart(2, "0")}`;

  const dateIsAllowed =
    !date || isDateAllowed(date);

  const addressLine = [clinic.address, clinic.city]
    .filter(Boolean)
    .join(" · ");

  return (
    <main className="booking-page">
      <div className="booking-container">
        <button
          className="booking-back"
          onClick={() => navigate("/dashboard")}
        >
          ← Voltar
        </button>

        <div className="booking-header">
          <span>Agendamento</span>

          <h1>
            Cuide de você
            <br />
            com calma.
          </h1>

          <p>
            Escolha o atendimento que melhor se
            encaixa na sua rotina.
          </p>
        </div>

        <form
          className="booking-form"
          onSubmit={handleSubmit}
        >
          <section className="booking-section">
            <span>01</span>

            <div>
              <h2>Escolha o atendimento</h2>

              {loading ? (
                <p>Carregando serviços...</p>
              ) : (
                <div className="booking-services">
                  {services.map((service) => (
                    <button
                      type="button"
                      key={service.id}
                      className={
                        serviceId === service.id
                          ? "selected"
                          : ""
                      }
                      onClick={() => {
                        setServiceId(service.id);
                        setTime("");
                        setAvailableTimes([]);
                        setMessage("");
                      }}
                    >
                      <strong>
                        {service.name}
                      </strong>

                      {service.description && (
                        <small>
                          {service.description}
                        </small>
                      )}

                      <span>
                        R${" "}
                        {Number(
                          service.price,
                        )
                          .toFixed(2)
                          .replace(".", ",")}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="booking-section">
            <span>02</span>

            <div>
              <h2>Escolha a modalidade</h2>

              <div className="booking-options">
                {clinic.onlineEnabled && (
                  <button
                    type="button"
                    className={
                      modality === "ONLINE"
                        ? "selected"
                        : ""
                    }
                    onClick={() =>
                      setModality("ONLINE")
                    }
                  >
                    <strong>Online</strong>

                    <small>
                      Atendimento por videochamada
                    </small>
                  </button>
                )}

                {clinic.inPersonEnabled && (
                  <button
                    type="button"
                    className={
                      modality === "IN_PERSON"
                        ? "selected"
                        : ""
                    }
                    onClick={() =>
                      setModality("IN_PERSON")
                    }
                  >
                    <strong>Presencial</strong>

                    <small>
                      Atendimento no consultório
                    </small>
                  </button>
                )}
              </div>

              {modality === "IN_PERSON" && addressLine && (
                <p>Endereço: {addressLine}</p>
              )}
            </div>
          </section>

          <section className="booking-section">
            <span>03</span>

            <div className="booking-date-fields">
              <div>
                <label htmlFor="date">
                  Data
                </label>

                <input
                  id="date"
                  type="date"
                  min={minimumDate}
                  value={date}
                  onChange={handleDateChange}
                  required
                />

                {date &&
                  !dateIsAllowed && (
                    <small
                      style={{
                        display: "block",
                        marginTop: "8px",
                        color: "#b06d6d",
                      }}
                    >
                      Escolha uma data entre
                      terca e sexta.
                    </small>
                  )}
              </div>

              <div>
                <label>
                  Horário
                </label>

                {!date ? (
                  <p>
                    Selecione uma data primeiro.
                  </p>
                ) : !dateIsAllowed ? (
                  <p>
                    Essa data nao possui
                    atendimento.
                  </p>
                ) : loadingTimes ? (
                  <p>
                    Buscando horarios...
                  </p>
                ) : availableTimes.length ===
                  0 ? (
                  <p>
                    Nenhum horario disponivel
                    para esta data.
                  </p>
                ) : (
                  <div className="booking-options">
                    {availableTimes.map(
                      (availableTime) => (
                        <button
                          type="button"
                          key={availableTime}
                          className={
                            time ===
                            availableTime
                              ? "selected"
                              : ""
                          }
                          onClick={() =>
                            setTime(
                              availableTime,
                            )
                          }
                        >
                          <strong>
                            {formatTime(
                              availableTime,
                            )}
                          </strong>
                        </button>
                      ),
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {selectedService && (
            <div className="booking-summary">
              <div>
                <span>Atendimento</span>

                <strong>
                  {selectedService.name}
                </strong>
              </div>

              <div>
                <span>Duração</span>

                <strong>
                  {selectedService.duration} min
                </strong>
              </div>

              <div>
                <span>Valor</span>

                <strong>
                  R${" "}
                  {Number(
                    selectedService.price,
                  )
                    .toFixed(2)
                    .replace(".", ",")}
                </strong>
              </div>
            </div>
          )}

          {message && (
            <div className="booking-message">
              {message}
            </div>
          )}

          <button
            className="booking-submit"
            type="submit"
            disabled={
              booking ||
              loading ||
              !serviceId ||
              !date ||
              !dateIsAllowed ||
              !time ||
              loadingTimes
            }
          >
            {booking
              ? "Reservando..."
              : "Continuar para o pagamento"}
          </button>

          <p className="booking-payment-info">
            O horário fica reservado por 30 minutos
            para você concluir o pagamento. A consulta
            só é confirmada depois dele.
          </p>
        </form>
      </div>
    </main>
  );
}

export default BookAppointment;