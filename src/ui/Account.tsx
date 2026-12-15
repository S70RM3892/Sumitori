import { useRef, useState } from 'react';
import { nameProblem, passphraseProblem } from '../online/account';
import { dojoCounts, enter, leave, useSession } from '../online/session';

/** 単語道場と同じ名前と合言葉でのログイン */
export function AccountButton() {
  const { account, dojo, dojoFailed, synced } = useSession();
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (kind: 'in' | 'up') => {
    const p = nameProblem(name) ?? passphraseProblem(pass);
    if (p) {
      setErr(p);
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await enter(kind, name, pass);
      setPass('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '通信できませんでした');
    }
    setBusy(false);
  };
  const close = () => ref.current?.close();
  const counts = dojo && dojoCounts(dojo);
  return (
    <>
      <button onClick={() => ref.current?.showModal()}>{account ? account.name : 'ログイン'}</button>
      <dialog ref={ref} onClick={(e) => e.target === ref.current && close()}>
        {account ? (
          <div className="sheet">
            <h2>{account.name}</h2>
            {counts ? (
              <p>
                単語道場で学んだ{counts.seen}語を読み込んだ。復習の期日が来ている{counts.due}語は、札に出やすくなる。
              </p>
            ) : (
              <p>{dojoFailed ? '単語道場の記録を読めなかった。札はふつうに配られる。' : '単語道場の記録を読んでいる…'}</p>
            )}
            {synced !== null && <p>{synced ? 'この作品の記録は、アカウントに保存している。' : 'この作品の記録は、今はこの端末にだけ残る。'}</p>}
            <div className="row">
              <button onClick={() => void leave().then(close)}>ログアウト</button>
              <button className="main" onClick={close}>
                閉じる
              </button>
            </div>
          </div>
        ) : (
          <form
            className="sheet"
            onSubmit={(e) => {
              e.preventDefault();
              void submit('in');
            }}
          >
            <h2>ログイン</h2>
            <p>単語道場と同じ名前と合言葉で入れる。復習の期日が来た語が、札に出やすくなる。</p>
            <label htmlFor="ac-name">名前</label>
            <input id="ac-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" />
            <label htmlFor="ac-pass">合言葉</label>
            <div className="field">
              <input id="ac-pass" type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
              <button type="button" onClick={() => setShow(!show)}>
                {show ? '隠す' : '表示'}
              </button>
            </div>
            <p className="err" role="alert">
              {err}
            </p>
            <div className="row">
              <button type="button" disabled={busy} onClick={() => void submit('up')}>
                新しく登録
              </button>
              <button className="main" disabled={busy}>
                {busy ? '確かめている…' : 'ログイン'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
