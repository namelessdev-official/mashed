import { useCallback, useEffect, useRef, useState } from "react";

type Settings = { quality: number; passes: number; scale: number; drift: number };

const presets: Record<string, Settings> = {
  "Mildly cursed": { quality: 38, passes: 3, scale: 78, drift: 1 },
  "Group chat": { quality: 16, passes: 8, scale: 54, drift: 2 },
  "Ancient meme": { quality: 7, passes: 15, scale: 31, drift: 4 },
};

const INITIAL = presets["Group chat"];

function Icon({ name, className = "" }: { name: "upload" | "download" | "refresh" | "image" | "lock"; className?: string }) {
  const paths = {
    upload: <><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M5 13v6h14v-6"/></>,
    download: <><path d="M12 4v12m0 0 4.5-4.5M12 16l-4.5-4.5"/><path d="M5 20h14"/></>,
    refresh: <><path d="M19 8a7 7 0 10.4 7"/><path d="M19 3v5h-5"/></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="1"/><circle cx="9" cy="10" r="2"/><path d="M4 17l5-4 3 2 3-4 5 6"/></>,
    lock: <><rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 016 0v3"/></>,
  };
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function RangeControl({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: string; onChange: (value: number) => void }) {
  const pct = ((value - min) / (max - min)) * 100;
  return <label className="control"><span className="control-label"><span>{label}</span><strong>{value}{unit}</strong></span><input type="range" min={min} max={max} value={value} style={{ "--fill": `${pct}%` } as React.CSSProperties} onChange={(event) => onChange(Number(event.target.value))} /></label>;
}

function formatBytes(bytes: number) {
  if (!bytes) return "--";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = url;
});

const canvasBlob = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((resolve, reject) => {
  canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not encode image")), "image/jpeg", quality);
});

export default function App() {
  const [sourceUrl, setSourceUrl] = useState("/demo-pigeon.jpg");
  const [fileName, setFileName] = useState("suspicious-pigeon.jpg");
  const [inputBytes, setInputBytes] = useState(0);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [settings, setSettings] = useState<Settings>(INITIAL);
  const [outputUrl, setOutputUrl] = useState("");
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [processing, setProcessing] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [split, setSplit] = useState(42);
  const [preset, setPreset] = useState("Group chat");
  const inputRef = useRef<HTMLInputElement>(null);
  const jobRef = useRef(0);

  useEffect(() => { fetch("/demo-pigeon.jpg").then((response) => response.blob()).then((blob) => setInputBytes(blob.size)).catch(() => undefined); }, []);

  const processImage = useCallback(async () => {
    const job = ++jobRef.current;
    setProcessing(true);
    try {
      let current: CanvasImageSource = await loadImage(sourceUrl);
      const natural = current as HTMLImageElement;
      const targetWidth = Math.max(80, Math.round(natural.naturalWidth * settings.scale / 100));
      const targetHeight = Math.max(80, Math.round(natural.naturalHeight * settings.scale / 100));
      setDimensions({ width: natural.naturalWidth, height: natural.naturalHeight });
      let previousBitmap: ImageBitmap | null = null;
      let lastBlob: Blob | null = null;

      for (let pass = 0; pass < settings.passes; pass++) {
        const canvas = document.createElement("canvas");
        canvas.width = targetWidth; canvas.height = targetHeight;
        const ctx = canvas.getContext("2d")!;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = pass % 3 === 0 ? "low" : "medium";
        const jitter = settings.drift ? ((pass % 3) - 1) * settings.drift : 0;
        ctx.fillStyle = pass % 2 ? "#f1efe5" : "#10100f";
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(current, jitter, -jitter, targetWidth, targetHeight);
        lastBlob = await canvasBlob(canvas, settings.quality / 100);
        if (previousBitmap) previousBitmap.close();
        previousBitmap = await createImageBitmap(lastBlob);
        current = previousBitmap;
      }

      if (!lastBlob || job !== jobRef.current) { previousBitmap?.close(); return; }
      const nextUrl = URL.createObjectURL(lastBlob);
      setOutputUrl((old) => { if (old.startsWith("blob:")) URL.revokeObjectURL(old); return nextUrl; });
      setOutputBlob(lastBlob);
      previousBitmap?.close();
    } catch (error) { console.error(error); }
    finally { if (job === jobRef.current) setProcessing(false); }
  }, [settings, sourceUrl]);

  useEffect(() => { const timer = window.setTimeout(processImage, 180); return () => window.clearTimeout(timer); }, [processImage]);

  const useFile = (file?: File) => {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    setSourceUrl((old) => { if (old.startsWith("blob:")) URL.revokeObjectURL(old); return url; });
    setFileName(file.name); setInputBytes(file.size); setSplit(50);
  };
  const updateSetting = (key: keyof Settings, value: number) => { setPreset(""); setSettings((current) => ({ ...current, [key]: value })); };
  const choosePreset = (name: string) => { setPreset(name); setSettings(presets[name]); };
  const download = () => {
    if (!outputBlob) return;
    const link = document.createElement("a"); link.href = outputUrl; link.download = `${fileName.replace(/\.[^.]+$/, "")}-mashed.jpg`; link.click();
  };

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" aria-label="MASHED home"><span className="brand-mark">M</span><span>MASHED</span></a>
      <p className="tagline">ruin your images beautifully</p>
      <div className="privacy"><Icon name="lock" className="size-4" /> 100% local</div>
    </header>
    <main className="workspace">
      <aside className="sidebar">
        <div className="side-heading"><p>DESTRUCTION PANEL</p><button className="icon-button" onClick={() => { setSettings(INITIAL); setPreset("Group chat"); }} title="Reset settings"><Icon name="refresh" className="size-4" /></button></div>
        <section className="preset-section"><span className="section-label">QUICK DAMAGE</span><div className="preset-list">
          {Object.keys(presets).map((name) => <button key={name} className={preset === name ? "active" : ""} onClick={() => choosePreset(name)}><span>{name}</span><small>{name === "Mildly cursed" ? "light" : name === "Group chat" ? "medium" : "obliterated"}</small></button>)}
        </div></section>
        <section className="sliders">
          <RangeControl label="JPEG quality" value={settings.quality} min={2} max={60} unit="%" onChange={(v) => updateSetting("quality", v)} />
          <RangeControl label="Re-encodes" value={settings.passes} min={1} max={20} unit="x" onChange={(v) => updateSetting("passes", v)} />
          <RangeControl label="Resolution" value={settings.scale} min={15} max={100} unit="%" onChange={(v) => updateSetting("scale", v)} />
          <RangeControl label="Pixel drift" value={settings.drift} min={0} max={8} unit="px" onChange={(v) => updateSetting("drift", v)} />
        </section>
        <button className="upload-button" onClick={() => inputRef.current?.click()}><Icon name="upload" className="size-5" /><span>Choose another victim<small>JPG, PNG, WEBP</small></span></button>
        <input ref={inputRef} className="hidden" type="file" accept="image/*" onChange={(event) => useFile(event.target.files?.[0])} />
      </aside>
      <section className="stage-wrap" onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); useFile(event.dataTransfer.files[0]); }}>
        <div className="stage-header"><div><span className="live-dot" /> LIVE PREVIEW <span className="file-name">/ {fileName}</span></div><div className="view-legend"><span className="before-key" /> BEFORE <span className="after-key" /> AFTER</div></div>
        <div className={`image-stage ${dragging ? "is-dragging" : ""}`}>
          <div className="compare" style={{ aspectRatio: dimensions.width ? `${dimensions.width}/${dimensions.height}` : "4/3" }}>
            {outputUrl && <img className="comparison-image after-image" src={outputUrl} alt="Heavily compressed result" />}
            <img className="comparison-image before-image" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} src={sourceUrl} alt="Original" />
            <div className="split-line" style={{ left: `${split}%` }}><span><b>‹</b><b>›</b></span></div>
            <input className="split-input" aria-label="Compare original and compressed image" type="range" min="0" max="100" value={split} onChange={(event) => setSplit(Number(event.target.value))} />
            {processing && <div className="processing"><span /> re-encoding bad decisions...</div>}
          </div>
          {dragging && <div className="drop-overlay"><Icon name="image" className="size-10" /><strong>DROP IT. WE'LL RUIN IT.</strong></div>}
        </div>
        <footer className="result-bar">
          <div className="result-stats"><div><span>ORIGINAL</span><strong>{formatBytes(inputBytes)}</strong></div><div className="arrow">→</div><div><span>MASHED</span><strong>{formatBytes(outputBlob?.size ?? 0)}</strong></div><div className="saved">{inputBytes && outputBlob ? `${Math.max(0, Math.round((1 - outputBlob.size / inputBytes) * 100))}% smaller` : "processing"}</div></div>
          <button className="download-button" onClick={download} disabled={!outputBlob || processing}><Icon name="download" className="size-5" /> DOWNLOAD DAMAGE</button>
        </footer>
      </section>
    </main>
  </div>;
}
