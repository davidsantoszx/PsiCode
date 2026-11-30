import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";

type NavItem = {
  label: string;
  path: string;
};

type NavGroup = {
  title: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Principal",
    items: [
      { label: "Dashboard", path: "/psicologa" },
      { label: "Agenda", path: "/psicologa/agenda" },
      { label: "Pacientes", path: "/psicologa/pacientes" },
      { label: "Sessões", path: "/psicologa/sessoes" },
      {
        label: "Prontuários",
        path: "/psicologa/prontuarios",
      },
    ],
  },
  {
    title: "Financeiro",
    items: [
      {
        label: "Consultório",
        path: "/psicologa/consultorio",
      },
      {
        label: "Financeiro",
        path: "/psicologa/financeiro",
      },
    ],
  },
  {
    title: "Análise",
    items: [
      {
        label: "Relatórios",
        path: "/psicologa/relatorios",
      },
      {
        label: "Configurações",
        path: "/psicologa/configuracoes",
      },
    ],
  },
];

function getStoredUser(): { name?: string } {
  try {
    return JSON.parse(
      localStorage.getItem("psicode_user") || "{}",
    );
  } catch {
    return {};
  }
}

function PsychologistSidebar() {
  const navigate = useNavigate();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);

  const user = getStoredUser();

  /*
   * No celular, o menu fecha ao trocar de pagina.
   */
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  function isActive(path: string) {
    /*
     * O Dashboard (/psicologa) so fica ativo na rota exata,
     * senao ele ficaria ativo em todas as paginas da psicologa.
     */
    if (path === "/psicologa") {
      return location.pathname === path;
    }

    return location.pathname.startsWith(path);
  }

  function logout() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");

    navigate("/login");
  }

  const openClass = menuOpen ? "open" : "";

  return (
    <aside className="psychologist-sidebar">
      <div className="psychologist-brand">
        <div className="psychologist-brand-mark">
          ✦
        </div>

        <div>
          <strong>PSICODE</strong>
          <span>Sistema clínico</span>
        </div>
      </div>

      <button
        type="button"
        className="psychologist-menu-toggle"
        onClick={() => setMenuOpen((current) => !current)}
        aria-expanded={menuOpen}
        aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
      >
        {menuOpen ? "✕" : "☰"}
      </button>

      <nav className={`psychologist-nav ${openClass}`}>
        {NAV_GROUPS.map((group) => (
          <div
            key={group.title}
            className="psychologist-nav-group"
          >
            <span>{group.title}</span>

            {group.items.map((item) => (
              <button
                key={item.path}
                className={
                  isActive(item.path) ? "active" : ""
                }
                onClick={() => navigate(item.path)}
              >
                {item.label}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div
        className={`psychologist-sidebar-bottom ${openClass}`}
      >
        <div className="psychologist-user">
          <div className="psychologist-avatar">
            {user.name?.charAt(0) || "P"}
          </div>

          <div>
            <strong>{user.name || "Psicóloga"}</strong>

            <span>Psicóloga</span>
          </div>
        </div>

        <button
          className="psychologist-logout"
          onClick={logout}
        >
          Sair
        </button>
      </div>
    </aside>
  );
}

export default PsychologistSidebar;