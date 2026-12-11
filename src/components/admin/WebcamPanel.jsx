import { useCallback, useEffect, useRef, useState } from 'react';
import { Video } from 'lucide-react';
import { connectWebcam } from '../../lib/webcam';

// Le code change à chaque lancement du relais : on le garde seulement le temps de l’onglet du navigateur.
const CODE_KEY = 'k2-webcam-code';
const savedCode = () => {
  try { return sessionStorage.getItem(CODE_KEY) ?? ''; } catch { return ''; }
};
const saveCode = value => {
  try {
    if (value) sessionStorage.setItem(CODE_KEY, value);
    else sessionStorage.removeItem(CODE_KEY);
  } catch {
    // Stockage indisponible : il faudra ressaisir le code.
  }
};

export default function WebcamPanel() {
  const [code, setCode] = useState(savedCode);
  const [state, setState] = useState('idle');
  const [message, setMessage] = useState('');
  const connection = useRef(null);
  const peer = useRef(null);
  const video = useRef(null);

  const release = useCallback(() => {
    connection.current?.abort();
    connection.current = null;
    peer.current?.close();
    peer.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  useEffect(() => {
    const hide = () => {
      if (!document.hidden || !connection.current) return;
      release();
      setState('idle');
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      release();
    };
  }, [release]);

  const start = async event => {
    event.preventDefault();
    if (connection.current || !code.trim()) return;
    setMessage('');
    setState('connecting');
    const controller = new AbortController();
    connection.current = controller;
    saveCode(code.trim());
    try {
      peer.current = await connectWebcam(code.trim(), {
        signal: controller.signal,
        onStream: stream => {
          if (connection.current === controller && video.current) video.current.srcObject = stream;
        },
        onLost: () => {
          if (connection.current !== controller) return;
          release();
          setState('idle');
          setMessage('Le direct s’est interrompu.');
        },
      });
      if (connection.current === controller) setState('live');
    } catch (error) {
      if (connection.current !== controller) return;
      release();
      setState('idle');
      if (error?.status === 401) {
        saveCode('');
        setCode('');
      }
      setMessage(error instanceof TypeError
        ? 'Relais local inaccessible. Vérifie qu’il est lancé et que le site est autorisé à y accéder.'
        : error.message);
    }
  };

  return (
    <div className="mt-4 border-t border-zinc-200 pt-4">
      <h4 className="flex items-center gap-2 font-semibold text-zinc-900">
        <Video size={17} className="text-violet-700" aria-hidden="true" /> Webcam de la K2
      </h4>
      <p className="mt-1 text-sm text-zinc-600">Le relais local ouvre le direct avec le code affiché dans son terminal. La vidéo vient ensuite directement de la K2.</p>
      {state === 'idle' ? (
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={start}>
          <label className="w-full max-w-64 text-sm font-medium">
            Code webcam
            <input type="password" className="field mt-1" autoComplete="off" spellCheck={false}
              value={code} onChange={event => setCode(event.target.value)} />
          </label>
          <button type="submit" className="btn btn-secondary" disabled={!code.trim()}>Afficher le direct</button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm font-semibold text-violet-800">{state === 'live' ? 'En direct' : 'Connexion à la caméra…'}</p>
          <button type="button" className="btn btn-ghost" onClick={() => { release(); setState('idle'); }}>Fermer le direct</button>
        </div>
      )}
      <video ref={video} hidden={state !== 'live'} autoPlay muted playsInline
        aria-label="Vue en direct de l’intérieur de la Creality K2"
        className="mt-2 max-h-[28rem] w-full rounded-xl bg-zinc-950 object-contain" />
      {message && <p role="alert" className="mt-2 text-sm text-rose-700">{message}</p>}
    </div>
  );
}
