import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Bell, CheckCheck, CheckCircle2, Info, Trash2, TriangleAlert } from "lucide-react";

const EVENT = "messageCenterUpdated";
const keyFor = scope => `alsyed_suite_messages_v1:${encodeURIComponent(scope.userId || "local")}:${encodeURIComponent(scope.businessId || "default")}`;
export function readAppMessages(scope) {
  try { const value = JSON.parse(localStorage.getItem(keyFor(scope)) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
}
export function publishAppMessage(message, options = {}) {
  const text = String(message || "").trim();
  if (!text) return null;
  const scope = options.scope || {};
  const list = readAppMessages(scope);
  const type = ["success","warning","error","info"].includes(options.type) ? options.type : (/fail|error|expired|unavailable|invalid|denied|permission|nahi/i.test(text) ? "error" : "info");
  const item = { id: options.id || ((typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random()), message: text.slice(0,4000), title: String(options.title || ({error:"Attention required",success:"Completed",warning:"Warning",info:"Information"}[type])), type, source: String(options.source || "App"), createdAt: new Date().toISOString(), readAt: null };
  const existingIndex = options.id ? list.findIndex(x => x.id === options.id) : -1;
  if (existingIndex >= 0) {
    const previous = list[existingIndex];
    list[existingIndex] = { ...item, createdAt: previous.createdAt, readAt: previous.readAt };
    try { localStorage.setItem(keyFor(scope), JSON.stringify(list)); window.dispatchEvent(new Event(EVENT)); return list[existingIndex]; } catch { return null; }
  }
  const duplicate = list.find(x => x.message === item.message && x.source === item.source && Date.now() - new Date(x.createdAt).getTime() < 30000);
  if (duplicate) return duplicate;
  list.unshift(item);
  try { localStorage.setItem(keyFor(scope), JSON.stringify(list)); window.dispatchEvent(new Event(EVENT)); return item; } catch (error) { console.warn("Could not save app message", error); return null; }
}
export function markAppMessageRead(id, scope) {
  const list = readAppMessages(scope).map(x => x.id === id ? {...x, readAt:x.readAt || new Date().toISOString()} : x);
  try { localStorage.setItem(keyFor(scope), JSON.stringify(list)); window.dispatchEvent(new Event(EVENT)); } catch {}
}
export function markAllAppMessagesRead(scope) {
  const now = new Date().toISOString();
  const list = readAppMessages(scope).map(x => ({...x, readAt:x.readAt || now}));
  try { localStorage.setItem(keyFor(scope), JSON.stringify(list)); window.dispatchEvent(new Event(EVENT)); } catch {}
}
export function clearReadAppMessages(scope) {
  const list = readAppMessages(scope).filter(x => !x.readAt);
  try { localStorage.setItem(keyFor(scope), JSON.stringify(list)); window.dispatchEvent(new Event(EVENT)); } catch {}
}

const icons = { error:AlertCircle, warning:TriangleAlert, success:CheckCircle2, info:Info };
const labels = { all:"All messages", unread:"Unread", error:"Errors", warning:"Warnings", success:"Success", info:"Information" };
export default function MessageCenter({user,businessId,online}) {
  const scope = useMemo(()=>({userId:user?.user?.id || user?.id || "local",businessId:businessId || "default"}),[user,businessId]);
  const [messages,setMessages] = useState(()=>readAppMessages(scope));
  const [filter,setFilter] = useState("all");
  useEffect(()=>{const refresh=()=>setMessages(readAppMessages(scope));refresh();window.addEventListener(EVENT,refresh);window.addEventListener("storage",refresh);return()=>{window.removeEventListener(EVENT,refresh);window.removeEventListener("storage",refresh);};},[scope]);
  const unread=messages.filter(x=>!x.readAt).length;
  const visible=messages.filter(x=>filter==="all" || (filter==="unread" ? !x.readAt : x.type===filter));
  return <div className="workspace-page message-center-page">
    <header className="workspace-page-heading"><div className="workspace-page-heading-icon"><Bell size={22}/></div><div className="workspace-page-heading-copy"><span className="workspace-eyebrow">AL SYED BUSINESS SUITE</span><h2>Messages Center</h2><p>App ke mukhtalif modules ke alerts, updates aur important notices ek jagah.</p></div><button className="workspace-button workspace-button-secondary" onClick={()=>markAllAppMessagesRead(scope)} disabled={!unread}><CheckCheck size={15}/> Mark all read</button></header>
    <div className="message-center-summary"><article className="workspace-card message-summary-card"><span>Total messages</span><strong>{messages.length}</strong></article><article className="workspace-card message-summary-card"><span>Unread messages</span><strong>{unread}</strong></article><article className="workspace-card message-summary-card"><span>Connection</span><strong className={online?"message-online":"message-offline"}>{online?"Online":"Offline"}</strong></article></div>
    <section className="workspace-card message-cloud-note"><div className="workspace-card-heading"><div className="workspace-card-heading-icon"><Info size={18}/></div><div><h3>Cloud inventory & data status</h3><p>Information notice</p></div></div>Products, categories aur audited stock changes Supabase mein save hote hain aur authorized devices ke darmiyan share hote hain. Kuch settings aur legacy browser records abhi device-local ho sakte hain. Browser backup Supabase database ka backup nahi hai.</section>
    <section className="message-list-section"><div className="message-list-heading"><div><h3>Message history</h3><p>Messages is browser mein account aur selected business ke hisaab se alag save hote hain.</p></div><button className="workspace-button workspace-button-secondary" disabled={!messages.some(x=>x.readAt)} onClick={()=>{if(window.confirm("Read messages ko is browser se clear kar dein? Unread messages safe rahenge."))clearReadAppMessages(scope);}}><Trash2 size={14}/> Clear read</button></div>
    <div className="message-filter-row">{Object.entries(labels).map(([key,label])=><button key={key} className={filter===key?"message-filter active":"message-filter"} onClick={()=>setFilter(key)}>{label}{key==="unread"?` (${unread})`:""}</button>)}</div>
    {visible.length ? <div className="message-list">{visible.map(item=>{const Icon=icons[item.type]||Info;return <article key={item.id} className={`workspace-card message-item message-${item.type} ${item.readAt?"is-read":"is-unread"}`}><span className="message-item-icon"><Icon size={19}/></span><div className="message-item-body"><div className="message-item-title"><strong>{item.title}</strong><span>{item.readAt?"Read":"Unread"}</span></div><p>{item.message}</p><small>{item.source} · {new Date(item.createdAt).toLocaleString("en-PK")}</small></div>{!item.readAt&&<button className="workspace-button workspace-button-secondary message-read-button" onClick={()=>markAppMessageRead(item.id,scope)}>Mark read</button>}</article>;})}</div> : <div className="workspace-card branch-empty-state message-empty"><Bell size={27}/><strong>{filter==="all"?"Abhi koi saved message nahi":"Is category mein koi message nahi"}</strong><p>Jab kisi module se message ya alert aayega, woh yahan record hoga.</p></div>}
    </section><p className="message-storage-note">Privacy: Message history filhaal isi browser/device par save hoti hai; dusre devices ke darmiyan sync abhi enabled nahi.</p>
  </div>;
}
