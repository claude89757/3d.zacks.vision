import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { ViewerPage } from "./pages/ViewerPage";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<ViewerPage />} />
      <Route path="/view/:playerId/:stroke" element={<LegacyRedirect />} />
      <Route path="/:playerId/:stroke" element={<ViewerPage />} />
      <Route path="*" element={<ViewerPage missingRoute />} />
    </Routes>
  );
}

function LegacyRedirect() {
  const { playerId, stroke } = useParams();
  return <Navigate to={`/${playerId ?? "zverev"}/${stroke ?? "forehand"}`} replace />;
}
