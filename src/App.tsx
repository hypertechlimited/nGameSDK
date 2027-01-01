import { EngineWorkbench } from './components/EngineWorkbench';
import { ErrorBoundary } from './components/ErrorBoundary';

export default function App() {
  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0c1620]">
      <ErrorBoundary fallbackTitle="AlpenCore Workbench Recovery">
        <EngineWorkbench />
      </ErrorBoundary>
    </main>
  );
}
