export default function CoordinateInput({id,value,disabled,title,label,onChange,onCancel,onApply,invalid,describedBy}:{
  id:string;value:string;disabled:boolean;title?:string;label:string;onChange:(value:string)=>void;
  onCancel:()=>void;onApply:()=>void;invalid:boolean;describedBy?:string;
}) {
  return <input id={id} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
    value={value} disabled={disabled} title={title} aria-label={label} aria-invalid={invalid}
    aria-describedby={describedBy} onChange={e=>onChange(e.currentTarget.value)}
    onKeyDown={e=>{
      if(e.nativeEvent.isComposing) return;
      if(e.key==="Escape") {e.preventDefault();onCancel();}
      if(e.key==="Enter") {e.preventDefault();onApply();}
    }}/>;
}
