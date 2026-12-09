import {useEffect,useState} from 'react';
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
export default function InstallApp(){
 const [offer,setOffer]=useState<InstallEvent|null>(null),[help,setHelp]=useState(false),[installed,setInstalled]=useState(()=>matchMedia('(display-mode: standalone)').matches);
 useEffect(()=>{const before=(event:Event)=>{event.preventDefault();setOffer(event as InstallEvent);};const done=()=>{setInstalled(true);setOffer(null);setHelp(false);};window.addEventListener('beforeinstallprompt',before);window.addEventListener('appinstalled',done);return()=>{window.removeEventListener('beforeinstallprompt',before);window.removeEventListener('appinstalled',done);};},[]);
 if(installed||/NBDashboardNative/.test(navigator.userAgent))return null;
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 async function install(){if(!offer){setHelp(!help);return;}await offer.prompt();await offer.userChoice;setOffer(null);}
 return <div style={{position:'fixed',bottom:18,right:18,zIndex:200,maxWidth:300}}><button onClick={install} style={{background:'#3367ca',color:'white',border:0,boxShadow:'0 4px 18px #18355c30'}}>Install NB Dashboard Ronaldo</button>{help&&<div role="status" style={{background:'#fff',color:'#24436c',border:'1px solid #d5e1f5',borderRadius:12,padding:16,marginTop:8,fontSize:13,lineHeight:1.6}}>{ios?'Open this website in Safari, tap Share, then Add to Home Screen.':'Open this website in Chrome or Microsoft Edge. In the browser menu, select Install NB Dashboard Ronaldo or Apps → Install this site as an app.'}<button onClick={()=>setHelp(false)} style={{marginTop:10}}>Close</button></div>}</div>;
}
