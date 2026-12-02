import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import Home from "./pages/Home";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import BookAppointment from "./pages/BookAppointment";
import PatientPayment from "./pages/PatientPayment";
import PatientProfile from "./pages/PatientProfile";
import PsychologistDashboard from "./pages/PsychologistDashboard";
import PsychologistAgenda from "./pages/PsychologistAgenda";
import PsychologistPatients from "./pages/PsychologistPatients";
import PsychologistPatientProfile from "./pages/PsychologistPatientProfile";
import PsychologistSessions from "./pages/PsychologistSessions";
import PsychologistRecords from "./pages/PsychologistRecords";
import PsychologistRecordDetail from "./pages/PsychologistRecordDetail";
import PsychologistAudit from "./pages/PsychologistAudit";
import PsychologistFinance from "./pages/PsychologistFinance";
import PsychologistClinic from "./pages/PsychologistClinic";
import PsychologistReports from "./pages/PsychologistReports";
import PsychologistSettings from "./pages/PsychologistSettings";

import ProtectedRoute from "./components/ProtectedRoute";
import RoleRoute from "./components/RoleRoute";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* SITE PUBLICO */}
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />

        {/* AREA DO PACIENTE */}
        <Route element={<ProtectedRoute />}>
          <Route element={<RoleRoute allowedRole="PATIENT" />}>
            <Route
              path="/dashboard"
              element={<Dashboard />}
            />

            <Route
              path="/dashboard/agendar"
              element={<BookAppointment />}
            />

            <Route
              path="/dashboard/pagamento/:id"
              element={<PatientPayment />}
            />

            <Route
              path="/dashboard/perfil"
              element={<PatientProfile />}
            />
          </Route>
        </Route>

        {/* AREA DA PSICOLOGA */}
        <Route element={<ProtectedRoute />}>
          <Route
            element={
              <RoleRoute allowedRole="PSYCHOLOGIST" />
            }
          >
            <Route
              path="/psicologa"
              element={<PsychologistDashboard />}
            />

            <Route
              path="/psicologa/agenda"
              element={<PsychologistAgenda />}
            />

            <Route
              path="/psicologa/pacientes"
              element={<PsychologistPatients />}
            />

            <Route
              path="/psicologa/pacientes/:id"
              element={<PsychologistPatientProfile />}
            />

            <Route
              path="/psicologa/sessoes"
              element={<PsychologistSessions />}
            />

            <Route
              path="/psicologa/prontuarios"
              element={<PsychologistRecords />}
            />

            <Route
              path="/psicologa/prontuarios/acessos"
              element={<PsychologistAudit />}
            />

            <Route
              path="/psicologa/prontuarios/:id"
              element={<PsychologistRecordDetail />}
            />

            <Route
              path="/psicologa/financeiro"
              element={<PsychologistFinance />}
            />

            <Route
              path="/psicologa/consultorio"
              element={<PsychologistClinic />}
            />

            <Route
              path="/psicologa/relatorios"
              element={<PsychologistReports />}
            />

            <Route
              path="/psicologa/configuracoes"
              element={<PsychologistSettings />}
            />

            {/*
              Enderecos da area da psicologa que nao existem
              (por exemplo, digitados errado) voltam ao
              dashboard em vez de abrir uma tela em branco.
            */}
            <Route
              path="/psicologa/*"
              element={
                <Navigate to="/psicologa" replace />
              }
            />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;