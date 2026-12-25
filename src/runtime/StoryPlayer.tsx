import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Phone } from "../Phone";
import { validateWork, type Work } from "../schema";
import { db } from "../persistence";
import { LocalEditor } from "./LocalEditor";
import { compileStory } from "../story-engine/compiler";
import "../styles.css";
import "./player.css";

const localKey = "foundphone-private-story-v1";
const maxBytes = 2 * 1024 * 1024;

function parseLocalStory(text: string) {
  const raw: unknown = JSON.parse(text);
  if (raw && typeof raw === "object" && "installedApps" in raw && Array.isArray(raw.installedApps) && "content" in raw && raw.content && typeof raw.content === "object" && "muse" in raw.content) {
    const apps: unknown[] = raw.installedApps;
    if (!apps.some(a => a === "muse" || (a && typeof a === "object" && "id" in a && a.id === "muse"))) apps.push({ id: "muse", name: "MUSE", installed: true, visible: true, dock: false, folder: "", icon: "" });
  }
  return compileStory(raw);
}

function StoryPlayer() {
  const [work, setWork] = useState<Work | null>(null);
  const [privateWork, setPrivateWork] = useState<Work | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState(false);
  const [editor, setEditor] = useState("");
  const [edited, setEdited] = useState<Work | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    try {
      const stored = localStorage.getItem(localKey);
      if (stored) setPrivateWork(parseLocalStory(stored).work);
    } catch {
      setNotice("저장된 파일을 읽지 못했습니다. 원본 JSON을 다시 가져오세요.");
    }
    fetch(
      new URLSearchParams(location.search).get("preview") === "test"
        ? "./test-work.json"
        : new URLSearchParams(location.search).get("template") === "blank"
          ? "./blank-work.json"
          : "./work.json",
      { signal: abort.signal },
    )
      .then((r) => {
        if (!r.ok) throw Error("기본 휴대전화를 열 수 없습니다.");
        return r.json();
      })
      .then((x) => setWork(validateWork(x)))
      .catch((e) => {
        if (e.name !== "AbortError") setError(String(e));
      });
    return () => abort.abort();
  }, []);
  const base = privateWork || work;
  const baseKey = base ? base.id + ":" + base.updatedAt : "";
  useEffect(() => {
    let alive = true;
    if (!baseKey) return;
    void db.works.get(baseKey).then(value => {
      if (!alive) return;
      setEdited(value ? validateWork({ ...value, id: base!.id }) : null);
      setLoadedKey(baseKey);
    }).catch(() => {
      if (alive) { setNotice("无法读取本地编辑存档"); setLoadedKey(baseKey); }
    });
    return () => { alive = false; };
  }, [baseKey, base]);
  const active = loadedKey === baseKey ? edited || base : null;
  async function saveEdit(next: Work) {
    if (!baseKey || next.id !== base?.id) throw Error("剧情已切换");
    const validated = validateWork(next);
    await db.works.put({ ...validated, id: baseKey });
    setEdited(validated);
    setNotice("已保存到本机");
  }
  useEffect(() => {
    if (active) {
      document.title = active.title;
      document.documentElement.lang = "ko-KR";
    }
  }, [active]);
  async function importFile(selected: File) {
    try {
      if (selected.size > maxBytes) throw Error("파일 크기는 2MB 이하여야 합니다.");
      const raw = await selected.text();
      const { story, work: compiled } = parseLocalStory(raw);
      if (compiled.id === work?.id || ["blank-phone", "ui-test-phone-v2", "dream-phone-ko-demo"].includes(compiled.id))
        throw Error("개인 이야기에는 별도의 ID가 필요합니다.");
      if (privateWork?.id === compiled.id) {
        if (compiled.updatedAt <= privateWork.updatedAt)
          throw Error("새 버전의 revision을 높여 주세요.");
        if (!window.confirm("새 이야기 버전으로 교체할까요? 이 버전의 플레이 진행은 초기화될 수 있습니다. 원본 JSON을 보관하세요.")) return;
      } else if (privateWork && !window.confirm("다른 이야기로 교체할까요? 원본 JSON을 보관하세요.")) return;
      localStorage.setItem(localKey, JSON.stringify(story));
      setPrivateWork(compiled);
      setNotice("가져오기 완료 · 이 브라우저에만 저장됨");
      setMenu(false);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <main className="story-runtime">
      {active ? <Phone key={active.id + ":" + active.updatedAt} work={active} onAdd={app => setEditor(app)} /> : <p role="status">{error || "휴대전화 여는 중…"}</p>}
      {active && editor && <LocalEditor work={active} initialApp={editor} onSave={saveEdit} onClose={() => setEditor("")} />}
      <div className="private-story-tools">
        <button type="button" aria-expanded={menu} onClick={() => setMenu(!menu)}>이야기 · 剧情</button>
        {menu && <section aria-label="本地剧情管理">
          <strong>本地剧情 · 로컬 이야기</strong>
          <p>选择 JSON 文件，仅在此浏览器读取及保存，不上传服务器。浏览器清理数据后可能丢失，请保留原始文件。</p>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => {
            const selected = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (selected) void importFile(selected);
          }} />
          <button type="button" onClick={() => file.current?.click()}>导入 / 更新 JSON</button>
          {active && <button type="button" onClick={() => { setEditor("contacts"); setMenu(false); }}>编辑人物 / 发布动态 / 照片</button>}
          {privateWork && <button type="button" onClick={() => {
            if (!window.confirm("移除本地剧情文件并返回演示？已有游戏存档不会自动删除。")) return;
            localStorage.removeItem(localKey);
            setPrivateWork(null);
            setNotice("已返回演示。");
          }}>返回公开演示</button>}
          <p role="status">{notice}</p>
          <button type="button" onClick={() => setMenu(false)}>关闭</button>
        </section>}
      </div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<StoryPlayer />);
