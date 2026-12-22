import { useEffect, useMemo, useState } from 'react';
import { SpiralTask } from '../engine/spiralTask';
import { SteadyEngine } from '../engine/steadyEngine';
import { useEngineVersion } from '../engine/useEngineVersion';
import { CompareView } from './CompareView';
import { ControlBar } from './ControlBar';
import { Header, type Mode } from './Header';
import { ReportDialog } from './ReportDialog';
import { SpiralView } from './SpiralView';

export function App() {
  const engine = useMemo(() => new SteadyEngine(), []);
  const spiral = useMemo(() => new SpiralTask(engine), [engine]);
  const [mode, setMode] = useState<Mode>('compare');
  const [reportOpen, setReportOpen] = useState(false);
  useEngineVersion(engine);
  useEffect(() => engine.start(), [engine]);

  const openReport = () => setReportOpen(true);
  return (
    <>
      <div className="app">
        <Header mode={mode} onMode={setMode} reportReady={spiral.finished !== null} onReport={openReport} />
        <ControlBar engine={engine} />
        {mode === 'compare' ? <CompareView engine={engine} /> : <SpiralView engine={engine} task={spiral} onReport={openReport} />}
      </div>
      {reportOpen && spiral.finished && <ReportDialog finished={spiral.finished} onClose={() => setReportOpen(false)} />}
    </>
  );
}
