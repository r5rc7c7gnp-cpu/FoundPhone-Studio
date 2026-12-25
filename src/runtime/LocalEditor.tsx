import { useState } from "react";
import { makeItem, safeMedia, type Work, type Item } from "../schema";

const options = [["contacts","人物 / 연락처"],["twitter","X"],["instagram","Instagram"],["muse","MUSE"],["photos","照片 / 사진"],["notes","备忘录"],["calendar","日历"],["kakao","KakaoTalk"],["phone","电话"]];
const empty = "";
export function LocalEditor({work, initialApp, onSave, onClose}: {
  work: Work; initialApp: string; onSave: (w: Work) => Promise<void>; onClose: () => void;
}) {
  const [app,setApp] = useState(options.some(o=>o[0]===initialApp)?initialApp:"contacts");
  const [id,setId] = useState("");
  const [title,setTitle] = useState("");
  const [body,setBody] = useState("");
  const [sender,setSender] = useState(work.phone.owner);
  const [media,setMedia] = useState("");
  const [story,setStory] = useState(false);
  const [time,setTime] = useState((work.phone.date || "2026-10-25")+" "+work.phone.time);
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const rows = work.data[app] || [];
  function select(item?: Item) {
    setId(item?.id || ""); setTitle(item?.title || ""); setBody(item?.body || "");
    setSender(item?.sender || work.phone.owner); setMedia((app==="contacts"?item?.avatar:item?.media)||empty);
    setStory(item?.meta.story==="true"); setTime(item?.time || (work.phone.date || "2026-10-25")+" "+work.phone.time);
  }
  async function picture(file: File) {
    try {
      if (!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type) || file.size>3*1024*1024) throw Error("仅支持 JPEG/PNG/WebP/GIF，最大 3MB");
      const data = await new Promise<string>((resolve,reject)=>{ const reader=new FileReader(); reader.onload=()=>resolve(String(reader.result)); reader.onerror=()=>reject(Error("图片读取失败")); reader.readAsDataURL(file); });
      if (!safeMedia(data)) throw Error("图片格式无效");
      setMedia(data); setStatus("照片已选择");
    } catch(e) { setStatus(String(e)); }
  }
  async function save(remove=false) {
    if(busy) return;
    if(!remove && !title.trim()) {setStatus("请填写名称 / 标题");return;}
    setBusy(true);
    try {
      const next=structuredClone(work);
      const old=rows.find(i=>i.id===id);
      if(remove) {
        if(!id || !window.confirm("删除这条本地内容？")) return;
        next.data[app]=rows.filter(i=>i.id!==id);
      } else {
        const item=makeItem({...old,title:title.trim(),body,sender:app==="contacts"?title.trim():sender.trim()||work.phone.owner,time,
          media:app==="contacts"?"":media,avatar:app==="contacts"?media:old?.avatar||"",
          outgoing:app==="kakao" && sender===work.phone.owner,
          kind:app==="contacts"?"text":app==="photos"?"image":["twitter","instagram","muse"].includes(app)?"post":app==="calendar"?"event":"text",
          meta:{...old?.meta,...(app==="instagram"?{story:String(story)}:{})}});
        next.data[app]=id?rows.map(i=>i.id===id?item:i):[...rows,item];
        const config=next.apps.find(a=>a.id===app);
        if(config && !config.installed) {config.installed=true;config.visible=true;}
        for(const a of next.apps.filter(a=>a.installed && a.visible)) {
          const before=work.apps.find(x=>x.id===a.id);
          if(before?.installed) continue;
          const key="foundphone-layout-v1:"+work.id;
          try { const raw=localStorage.getItem(key); if(raw) {const layout=JSON.parse(raw); if(Array.isArray(layout.apps)) {layout.apps=layout.apps.map((x: {id:string})=>x.id===a.id?{...x,installed:true,visible:true}:x);localStorage.setItem(key,JSON.stringify(layout));}} } catch { /* editor data still saved */ }
        }
        if(app==="contacts"&&!old) {
          const chat=next.apps.find(a=>a.id==="kakao");
          if(chat){chat.installed=true;chat.visible=true;}
          next.data.kakao=[...(next.data.kakao||[]),makeItem({title:title.trim(),sender:title.trim(),body:"",time,avatar:media,meta:{local:"true",profile:"true"}})];
        }
        if(app==="contacts"&&old) {
          next.data.kakao=(next.data.kakao||[]).map(i=>i.title===old.title?{...i,title:item.title,sender:i.outgoing?i.sender:item.title,avatar:i.outgoing?i.avatar:item.avatar}:i);
        }
      }
      await onSave(next); select(); setStatus("已保存 · 仅本机");
    }catch(e){setStatus(String(e));}finally{setBusy(false);}
  }
  return <div className="local-editor-overlay"><section className="local-editor" role="dialog" aria-label="本地编辑器">
    <header><strong>自定义手机 · 편집</strong><button onClick={onClose}>关闭</button></header>
    <label>应用<select value={app} onChange={e=>{setApp(e.target.value);setId("");setTitle("");setBody("");setMedia("");setStory(false);}}>{options.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <label>编辑已有内容<select value={id} onChange={e=>select(rows.find(i=>i.id===e.target.value))}><option value="">新增</option>{rows.map(i=><option key={i.id} value={i.id}>{i.title} · {i.body.slice(0,24)}</option>)}</select></label>
    <label>名称 / 标题<input value={title} maxLength={1000} onChange={e=>setTitle(e.target.value)}/></label>
    {app!=="contacts"&&<label>发送者<input value={sender} onChange={e=>setSender(e.target.value)}/></label>}
    <label>{app==="contacts"?"人物设定 / 备注":"内容"}<textarea rows={4} value={body} onChange={e=>setBody(e.target.value)}/></label>
    <label>剧情时间<input value={time} onChange={e=>setTime(e.target.value)}/></label>
    {app==="instagram"&&<label><input type="checkbox" checked={story} onChange={e=>setStory(e.target.checked)}/> 发布 Story</label>}
    <label>照片 / 头像<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>{const file=e.target.files?.[0];if(file)void picture(file);}}/></label>
    {media&&<><img src={media} alt="本地预览"/><button onClick={()=>setMedia("")}>移除照片</button></>}
    <button disabled={busy} onClick={()=>void save()}>{id?"保存修改":"发布 / 新增"}</button>
    {id&&<button disabled={busy} onClick={()=>void save(true)}>删除</button>}
    <p role="status">{status}</p><small>仅保存在当前浏览器，不会发布到真实社交平台。</small>
  </section></div>;
}
