import { useCallback, useEffect, useRef, useState } from 'react';
import { Video } from 'lucide-react';
import { watchWebcam } from '../../lib/webcam';

export default function WebcamPanel() {
  const [code, setCode] = useState('');
  const [state, setState] = useState('idle');
  const [message, setMessage] = useState('');
  const connection = useRef(null);
  const image = useRef(null);
  const objectUrl = useRef(null);

  const release = useCallback(() => {
    connection.current?.abort();
    connection.current = null;
    image.current?.removeAttribute('src');
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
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
    try {
      await watchWebcam(code.trim(), controller, frame => {
        if (connection.current !== controller || !image.current) return;
        const previous = objectUrl.current;
        objectUrl.current = URL.createObjectURL(frame);
        image.current.src = objectUrl.current;
        if (previous) URL.revokeObjectURL(previous);
        setState('live');
      });
    } catch (error) {
      if (connection.current !== controller) return;
      const reason = controller.signal.aborted ? controller.signal.reason : error;
      release();
      setState('idle');
      setMessage(reason instanceof TypeError ? 'Relais local inaccessible. Vérifie qu’il est lancé et que le site est autorisé à y accéder.' : reason.message);
    }
  };

  return (
    <div className="mt-4 border-t border-zinc-200 pt-4">
      <h4 className="flex items-center gap-2 font-semibold text-zinc-900">
        <Video size={17} className="text-violet-700" aria-hidden="true" /> Webcam de la K2
      </h4>
      <p className="mt-1 text-sm text-zinc-600">Le flux passe par le relais local et nécessite le code affiché dans son terminal.</p>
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
      <img ref={image} hidden={state !== 'live'} alt="Vue en direct de l’intérieur de la Creality K2"
        className="mt-2 max-h-[28rem] w-full rounded-xl bg-zinc-950 object-contain" />
      {message && <p role="alert" className="mt-2 text-sm text-rose-700">{message}</p>}
    </div>
  );
}
