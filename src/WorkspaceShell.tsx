import {useEffect,useState,type ReactNode} from 'react';
import {LayoutDashboard,Users,Clock,Building2,Gift,FileText,ScanSearch,Link2,UserPlus,LockKeyhole,LogOut,ChevronRight,Sun,Moon} from 'lucide-react';
type Account={email:string;name:string;role:'owner'|'operator'|'viewer'};
type Props={user:Account;view:string;busy:boolean;duplicates:number;onNavigate:(view:string)=>void;children:ReactNode};
const destinations=[{icon:LayoutDashboard,label:'Overview'},{icon:Users,label:'Client P&L'},{icon:Clock,label:'Off Client'},{icon:Building2,label:'Agency Report'},{icon:Gift,label:'Bonus Report'},{icon:FileText,label:'Report'},{icon:ScanSearch,label:'UTR finder'},{icon:Link2,label:'Sheet sources'}];
export default function WorkspaceShell({user,view,busy,duplicates,onNavigate,children}:Props){
 const [theme,setTheme]=useState<'dark'|'light'>(()=>{try{return localStorage.getItem('nb-dashboard-theme')==='light'?'light':'dark';}catch{return 'dark';}});
 useEffect(()=>{try{localStorage.setItem('nb-dashboard-theme',theme);}catch{}},[theme]);
 function select(label:string,event?:React.MouseEvent<HTMLElement>){onNavigate(label);event?.currentTarget.closest('details')?.removeAttribute('open');}
 return <div className="shell workspace-horizontal" data-theme={theme}><main>
  <header className="workspace-topbar">
   <button className="workspace-brand" onClick={()=>onNavigate('Overview')} aria-label="NB Dashboard Ronaldo overview"><span><img src="/nb-logo.svg" alt="" aria-hidden="true" style={{display:'block',width:'100%',height:'100%',borderRadius:'inherit'}}/></span><b>NB<span> DASHBOARD</span></b></button>
   <nav className="workspace-nav" aria-label="Dashboard reports">{destinations.map(({icon:Icon,label})=><button key={label} title={label} aria-label={label} aria-current={view===label?'page':undefined} className={view===label?'active':''} onClick={()=>onNavigate(label)}><Icon size={15}/><span>{label}</span>{label==='UTR finder'&&duplicates>0&&<i>{duplicates}</i>}</button>)}</nav>
   <div className="workspace-utilities"><button className="workspace-theme-toggle" aria-label={theme==='dark'?'Switch to light theme':'Switch to dark theme'} onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={16}/>:<Moon size={16}/>}<span>{theme==='dark'?'Light':'Dark'}</span></button><details className="workspace-account"><summary aria-label={user.role==='owner'?'Owner profile menu':'Account menu'} title={user.name||user.email}><span>{(user.name||user.email).slice(0,1).toUpperCase()}</span></summary><div className="workspace-account-menu"><div className="workspace-account-info"><b>{user.name||user.email}</b><small>{user.email}</small><span>{user.role==='owner'?'Owner':user.role==='operator'?'Operator':'Viewer'}</span></div>{user.role==='owner'&&<><button onClick={e=>select('Team',e)}><UserPlus size={15}/>Team management<ChevronRight size={13}/></button><button onClick={e=>select('Activity History',e)}><FileText size={15}/>Activity History<ChevronRight size={13}/></button></>}<button onClick={e=>select('My password',e)}><LockKeyhole size={15}/>My password<ChevronRight size={13}/></button><form method="post" action="/auth/logout"><button type="submit"><LogOut size={15}/>Sign out</button></form></div></details></div>
  </header>
  <div className="workspace-pagebar"><div><span className="workspace-section-label">NB WORKSPACE</span><h1>{view==='Team'?'Team management':view}</h1></div><div className="workspace-status"><span className={'dot'+(busy?' spin':'')}/><div><b>{busy?'Syncing sheets':'Live workspace'}</b><small>Shared data · 2s / Sheets · 5s</small></div></div></div>
  {children}
 </main></div>;
}
