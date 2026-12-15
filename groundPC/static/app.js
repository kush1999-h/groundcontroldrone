 'use strict';
const $=id=>document.getElementById(id);
let csrf='',connected=false,state=null,stateReceivedAt=null,lastEvent=0,busy=false,holdBusy=false,commandSerial=0,frameUrl=null;
function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
async function api(path,body){
 const response=await fetch(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-Local-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed');return data;
}
function svg(tag,attrs,text){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;return el;}
function draw(){
 const p=state?.plan,points=p?.waypoints||[],fence=p?.fence||[],vehicle=state?.telemetry;
 const valid=pt=>Number.isFinite(pt.lat)&&Number.isFinite(pt.lon);
 const all=[...points,...fence,...(vehicle&&valid(vehicle)?[vehicle]:[])].filter(valid);
 const g=$('mapContent');g.replaceChildren();if(!all.length)return;
 const lat=all.reduce((s,p)=>s+p.lat,0)/all.length,lon=all.reduce((s,p)=>s+p.lon,0)/all.length;
 const local=p=>[(p.lon-lon)*111195*Math.cos(lat*Math.PI/180),(p.lat-lat)*111195];
 const width=$('map').clientWidth||800,height=$('map').clientHeight||340;
 $('map').setAttribute('viewBox',`0 0 ${width} ${height}`);
 const ext=all.map(local),scale=Math.min((width-70)/Math.max(20,2*Math.max(...ext.map(p=>Math.abs(p[0])))),(height-60)/Math.max(20,2*Math.max(...ext.map(p=>Math.abs(p[1])))));
 const xy=p=>{const [e,n]=local(p);return [width/2+e*scale,height/2-n*scale];};
 if(p?.follow_supported)g.append(svg('polygon',{points:fence.map(pt=>xy(pt).join(',')).join(' '),fill:'#163d3e',stroke:'#67e2c0','stroke-width':2}));
 if(points.length)g.append(svg('polyline',{points:points.map(pt=>xy(pt).join(',')).join(' '),fill:'none',stroke:'#f2c574','stroke-width':2}));
 points.forEach(pt=>{const [x,y]=xy(pt);g.append(svg('circle',{cx:x,cy:y,r:9,fill:'#142e36',stroke:'#67e2c0'}));g.append(svg('text',{x,y:y+4,'text-anchor':'middle'},pt.seq));});
 if(vehicle&&valid(vehicle)){const [x,y]=xy(vehicle);g.append(svg('path',{d:'M 0 -13 L 9 10 L 0 6 L -9 10 Z',fill:'#f2c574',transform:`translate(${x} ${y}) rotate(${vehicle.yaw_deg||0})`}));}
 $('mapInfo').textContent=`North ↑ · ${points.length} navigation items · read-only grid (not terrain)`;
 const table=$('waypoints');table.replaceChildren();for(const pt of points){const row=document.createElement('tr');for(const value of [pt.seq,pt.lat.toFixed(7),pt.lon.toFixed(7),`${pt.altitude_m} m / frame ${pt.frame}`]){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}table.append(row);}
}
$('connect').onclick=async()=>{try{await api('/api/connect',{url:$('piUrl').value,token:$('token').value});connected=true;$('token').value='';notice('Connected. Mission Planner owns mission and vehicle configuration.');}catch(e){notice(e.message,true);}};
$('notifications').onclick=async()=>{if(!('Notification'in window))return notice('Use Activity for notifications');notice(`Desktop notifications: ${await Notification.requestPermission()}`);};
function notifyEvents(events){
 if(events.length&&events.at(-1).id<lastEvent)lastEvent=0;
 for(const event of events){if(event.id>lastEvent&&event.kind==='person'){notice(event.text);if('Notification'in window&&Notification.permission==='granted')new Notification('Human detected',{body:event.text,tag:'human-detection'});}lastEvent=Math.max(lastEvent,event.id);}
 const list=$('events');list.replaceChildren();for(const event of [...events].reverse().slice(0,30)){const li=document.createElement('li'),t=document.createElement('time');t.textContent=new Date(event.time*1000).toLocaleTimeString();li.append(t,document.createTextNode(event.text));list.append(li);}$('eventCount').textContent=`${events.length} events`;
}
async function command(name,fields={}){
 const isHold=['hold','rtl','land'].includes(name)||(name==='detection_set'&&!fields.enabled);
 if(isHold?holdBusy:(busy||holdBusy))return;
 let serial;
 try{
  if(['resume','follow','land','rtl','watch','app_restore','rc_configure'].includes(name)||(name==='detection_set'&&fields.enabled)){
   const message=name==='detection_set'?'Enable human detection Hold? Confirmed human triggers BRAKE; 10 continuous seconds of human loss on healthy video can automatically resume AUTO.':name==='rc_configure'?'Confirm landed/disarmed channel verification? Flight sticks and CH6 must remain unchanged. Selector APP, release enable OFF and SE released.':name==='app_restore'?'Restore APP accessory ownership? Detection and cancelled drop schedules must be enabled explicitly.':name==='follow'?`Follow this person at ${fmt(state?.follow_distance_m ?? 1.8288,' m',2)} slant range, holding engagement altitude?`:name==='resume'?'Resume stored Mission Planner mission? AUTO uses mission altitude targets. Detection Hold stays inhibited until no person is visible for 2 seconds.':name==='rtl'?'Return to launch using Pixhawk RTL altitude and landing settings? Mission altitude is not the RTL altitude.':`${name.toUpperCase()} — confirm for ${state?.demo?'demo':'vehicle'}?`;
   if(!confirm(message))return;
  }
  serial=++commandSerial;
  if(isHold)holdBusy=true;else busy=true;
  updateButtons();notice(`${name}: waiting for Pi / ArduCopter…`);
  const reply=await api('/api/command',{id:crypto.randomUUID(),command:name,...fields});if(!reply.ok)throw Error(reply.error||'Command pending');
  if(serial===commandSerial)notice(reply.message||`${name}: confirmed · ${reply.phase}`);
 }catch(e){if(serial===undefined||serial===commandSerial)notice(e.message,true);}finally{if(isHold)holdBusy=false;else busy=false;updateButtons();}
}
$('adopt').onclick=()=>command('adopt');for(const b of document.querySelectorAll('[data-command]'))b.onclick=()=>command(b.dataset.command);
function updateButtons(){
 updateAccessoryButtons();
 const linked=connected&&state?.telemetry?.connected;
 const pending=busy||holdBusy||state?.busy;
 for(const button of document.querySelectorAll('[data-command]')){
  const permission=state?.actions?.[button.dataset.command];
  const waiting=['hold','rtl','land'].includes(button.dataset.command)?holdBusy:pending;
  button.disabled=!linked||waiting||!permission?.allowed;
  button.title=!linked?'Pi/Pixhawk connection unavailable':waiting?'Command pending; Disengage can cancel a pending engagement':permission?.reason||'';
 }
 updateControlStatus(pending);
 const permission=state?.actions?.adopt;
 $('adopt').disabled=!linked||pending||!permission?.allowed;$('adopt').title=permission?.reason||'';
 for(const [name,label] of [['follow','Engage'],['hold','Disengage / Hold'],['resume','Resume']]){
  const permission=state?.actions?.[name];
  $(name+'Status').textContent=`${label}: ${!linked?'connection unavailable':permission?.allowed?'available':permission?.reason||'waiting for status'}`;
 }
}
const fmt=(value,suffix='',digits=1)=>typeof value==='number'&&Number.isFinite(value)?value.toFixed(digits)+suffix:'—';
async function poll(){
 try{
  state=await api('/api/status');stateReceivedAt=new Date().toISOString();connected=true;
  $('planState').textContent=state.plan ? `${state.plan.mission.length} Mission Planner mission items · ${state.plan.follow_supported?'Follow fence supported':state.plan.follow_block_reason}` : 'Read aircraft mission while disarmed';
  $('linkDot').classList.add('live');$('linkStatus').textContent=state.telemetry.connected?'Pi + Pixhawk connected':'Pi connected · Pixhawk offline';
  $('demoBadge').classList.toggle('hidden',!state.demo);$('demoControls').classList.toggle('hidden',!state.demo);
  const t=state.telemetry,v=state.vision;
  $('follow').textContent=`Engage follow — GUIDED · ${fmt(state.follow_distance_m ?? 1.8288,' m',2)}`;
  $('flightMode').textContent=t.mode;
  $('firmware').textContent=`${t.firmware_family||'Unknown'} ${t.firmware||'—'} · ${t.release_name||'unknown'}${t.firmware_git_hash?' · '+t.firmware_git_hash:''}${t.supported?' · supported build':' · telemetry only'}`;$('phase').textContent=state.phase;$('altitude').textContent=fmt(t.altitude_m,' m');$('battery').textContent=fmt(t.battery_pct,'%',0);$('range').textContent=fmt(v.range_m,' m');
  $('reason').textContent=state.reason+(t.support_reason?' · '+t.support_reason:'')+(t.error?' · '+t.error:'')+(!state.allow_flight?' · Commands disabled on Pi.':'')+(!state.calibrated?' · Follow mount calibration required.':'')+(state.follow_block_reason?' · Follow blocked: '+state.follow_block_reason:'')+(state.follow_speed_limit_mps!=null?' · Follow cap '+fmt(state.follow_speed_limit_mps,' m/s',2):'')+(state.detection_hold_inhibited?' · Detection Hold waiting for scene to clear.':'');
  $('altitudePolicy').textContent=t.mode==='RTL'?'RTL: Pixhawk controls return altitude and landing; mission altitude does not set RTL altitude.':t.mode==='AUTO'?'AUTO: Pixhawk follows mission altitude targets, including takeoff and landing.':t.mode==='BRAKE'?'BRAKE: Pixhawk holds position and estimated altitude; gimbal tracking continues.':state.phase==='FOLLOW'?`GUIDED follow: hold engagement altitude ${fmt(state.follow_altitude_m,' m')} above home.`:'No Pi follow altitude target is active.';
  $('personBadge').textContent=v.person?'PERSON DETECTED':'SEARCHING';$('cameraInfo').textContent=`${v.camera_status||'Starting'} · Camera ${fmt(v.capture_fps)} / AI ${fmt(v.detection_fps)} fps`;
  $('gimbal').textContent=`Pan ${fmt(v.pan,'°')} / Tilt ${fmt(v.tilt,'°')}`;
  $('rangeQuality').textContent=(v.range_stable?'Stable centered range':v.range_status||'Waiting for LiDAR')
   +(Number.isFinite(v.range_strength)?` · strength ${v.range_strength}`:'')
   +(v.range_m==null&&Number.isFinite(v.range_raw_m)?` · raw ${fmt(v.range_raw_m,' m',2)}`:'');
  notifyEvents(state.events);draw();
  updateOperatingStatus();
 }catch(e){connected=false;$('linkDot').classList.remove('live');$('linkStatus').textContent='Disconnected';$('reason').textContent=e.message;}
 updateButtons();setTimeout(poll,500);
}
async function lease(){try{if(connected)await api('/api/lease',{});}catch{}setTimeout(lease,800);}
async function video(){
 try{if(!connected)throw Error('offline');const response=await fetch('/api/frame');if(!response.ok)throw Error('no frame');const url=URL.createObjectURL(await response.blob());const previous=frameUrl;frameUrl=url;$('camera').src=url;$('camera').style.display='block';$('videoPlaceholder').style.display='none';if(previous)URL.revokeObjectURL(previous);
 }catch{$('camera').style.display='none';$('videoPlaceholder').style.display='block';}setTimeout(video,150);
}
(async()=>{try{const session=await api('/api/session');csrf=session.csrf;$('piUrl').value=session.pi_url||'http://192.168.43.100:8765';}catch(e){notice(e.message,true);}poll();lease();video();})();

let payloadBusy=false,ledBusy=false;
function updateAccessoryButtons(){
 const a=state?.accessories,p=a?.payload,led=a?.led,live=connected&&!!state;
 const permission=name=>state?.actions?.[name]||{allowed:false,reason:'Waiting for updated Pi service'};
 const ledAction=led?.commanded_on?'led_off':'led_on';
 $('ledFire').textContent=led?.commanded_on?'Fire — LED OFF':'Fire — LED ON';
 $('ledFire').disabled=!live||(!led?.commanded_on&&ledBusy)||!permission(ledAction).allowed;
 $('ledStatus').textContent=`LED: ${led?.commanded_on?'ON commanded':'OFF commanded'} · ${led?.error||permission('led_on').reason||'Fire available'}`;
 const select=$('payloadWaypoint'),previous=select.value;
 const points=p?.waypoints||[];
 const signature=JSON.stringify(points);
 if(select.dataset.points!==signature){
  select.dataset.points=signature;select.replaceChildren();
  const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=points.length?'Choose a mission waypoint':'Read mission containing navigation waypoints';select.append(placeholder);
  for(const pt of points){const option=document.createElement('option');option.value=String(pt.seq);option.textContent=`WP ${pt.seq} · ${pt.lat.toFixed(7)}, ${pt.lon.toFixed(7)} · ${pt.altitude_m} m / frame ${pt.frame}`;select.append(option);}
  if(points.some(pt=>String(pt.seq)===previous))select.value=previous;
 }
 if(p?.selected_seq!=null)select.value=String(p.selected_seq);
 select.disabled=payloadBusy||p?.selected_seq!=null||!!state?.telemetry?.armed;
 for(const [id,name] of [['payloadPrepare','payload_prepare'],['payloadArm','payload_arm'],['payloadDrop','payload_drop'],['payloadCancel','payload_cancel']]){
  const allow=permission(name);const waiting=name!=='payload_cancel'&&payloadBusy;
  $(id).disabled=!live||waiting||!allow.allowed||(name==='payload_arm'&&!select.value);
  $(id).title=waiting?'Payload operation pending':allow.reason;
 }
 const airborne=state?.telemetry?.armed||state?.telemetry?.in_air;
 $('payloadDrop').textContent=airborne?'Drop payload — manual':'Ground release test — remove propellers';
 $('payloadStatus').textContent=`Payload: ${p?.state||'unavailable'} · auto ${p?.schedule||'off'}${p?.selected_seq!=null?' · WP '+p.selected_seq:''} · ${p?.error||p?.reason||''}`;
 if(Number.isFinite(p?.closed_angle)&&Number.isFinite(p?.release_angle))$('payloadStatus').textContent+=` · CH${p.channel}: closed ${p.closed_angle}° / open ${p.release_angle}°`;
 $('payloadPermission').textContent=`Prepare: ${permission('payload_prepare').reason||'available'} · Auto: ${permission('payload_arm').reason||'choose a waypoint and arm'} · Manual: ${permission('payload_drop').reason||'available'}`;
 $('demoReached').classList.toggle('hidden',!state?.demo);
 $('demoReached').disabled=!live||!permission('demo_waypoint_reached').allowed;
}
async function accessoryCommand(name,fields={}){
 const isLed=name==='led_set',urgent=(isLed&&!fields.on)||name==='payload_cancel';
 if(!urgent&&(isLed?ledBusy:payloadBusy))return;
 const prompts={payload_prepare:'Landed, disarmed and propellers removed? Close the mechanism and mark a newly loaded payload ready?',payload_arm:`Arm ONE automatic payload release at waypoint ${fields.seq}? Existing mission continues without adding a stop.`,payload_drop:state?.telemetry?.armed||state?.telemetry?.in_air?'Release the payload NOW? This cancels automatic drop and stays open.':'GROUND RELEASE TEST: propellers removed and drop area clear? Release now?'};
 if(prompts[name]&&!confirm(prompts[name]))return;
 const serial=++commandSerial;
 if(!urgent){if(isLed)ledBusy=true;else payloadBusy=true;}
 updateButtons();
 try{
  const reply=await api('/api/command',{id:crypto.randomUUID(),command:name,...fields,...(prompts[name]?{confirm:true}:{})});
  if(!reply.ok)throw Error(reply.error||'Accessory command pending');
  if(serial===commandSerial&&state&&reply.accessories)state={...state,accessories:reply.accessories,actions:reply.actions||state.actions};
  if(serial===commandSerial)notice(`${name}: command accepted; check accessory status`);
 }catch(e){if(serial===commandSerial)notice(e.message,true);}
 finally{if(!urgent){if(isLed)ledBusy=false;else payloadBusy=false;}updateButtons();}
}
$('ledFire').onclick=()=>accessoryCommand('led_set',{on:!state?.accessories?.led?.commanded_on});
$('payloadPrepare').onclick=()=>accessoryCommand('payload_prepare');
$('payloadArm').onclick=()=>accessoryCommand('payload_arm',{seq:Number($('payloadWaypoint').value)});
$('payloadCancel').onclick=()=>accessoryCommand('payload_cancel');
$('payloadDrop').onclick=()=>accessoryCommand('payload_drop');
$('demoReached').onclick=()=>accessoryCommand('demo_waypoint_reached');
$('payloadWaypoint').onchange=()=>updateButtons();


function updateControlStatus(pending){
 const supported=state?.api_version===2&&state?.capabilities?.includes('loss_resume');
 const enabled=!!state?.detection?.enabled;
 const permission=state?.actions?.[enabled?'detection_disable':'detection_enable'];
 $('watch').textContent=enabled?'Disable detection Hold':'Enable detection Hold';
 $('watch').disabled=!connected||!supported||(!enabled&&pending)||!permission?.allowed;
 $('watch').title=!supported?'Update Pi and ground app together to version 2':permission?.reason||'';
 $('watch').setAttribute('aria-pressed',String(enabled));
 const rc=state?.rc;
 $('appRestore').disabled=!connected||pending||!state?.actions?.app_restore?.allowed;
 const ground=!!state?.actions?.rc_configure?.allowed;
 $('rcEnable').disabled=!connected||pending||!ground;
 $('rcDisable').disabled=!connected||pending||!ground;
 for(const id of ['rcSelector','rcDial','rcGuard','rcRelease'])$(id).disabled=!ground;
}
function updateOperatingStatus(){
 const d=state?.detection,rc=state?.rc,cs=state?.command_status;
 $('appVersion').textContent=`Ground 2.0.1 / Pi ${state?.version||'older API — update required'}`;
 $('ownership').textContent=`Accessories: ${rc?.owner||'APP'}`;
 $('payloadOwner').textContent=`Payload owner: ${['RTL','LAND'].includes(state?.telemetry?.mode)||state?.telemetry?.failsafe?'BLOCKED':rc?.owner||'APP'}`;
 $('detectionStatus').textContent=`Detection Hold ${d?.enabled?'ON':'OFF'}${d?.hold_cause?' · '+d.hold_cause+' Hold':''}`;
 $('lossCountdown').textContent=d?.reason||(Number.isFinite(d?.loss_remaining_s)?`Human lost — Resume in ${d.loss_remaining_s.toFixed(1)} s`:'No automatic Resume pending');
 $('lossCountdown').classList.toggle('warning',!!d?.reason);
 $('commandStatus').textContent=cs?.action?`${cs.action}: ${cs.status} · ${cs.reason}`:'No pending aircraft command';
 const m=state?.mission_execution;
 $('missionExecution').textContent=m?`${state?.telemetry?.mode||'UNKNOWN'} · mission ${m.state} · item ${m.seq??'—'} ${m.command_name} · ground speed ${fmt(m.ground_speed_mps,' m/s',2)} · waypoint distance ${fmt(m.waypoint_distance_m,' m')}. ${m.detail}`:'Update Pi for active mission command and movement diagnostics.';
 $('rcStatus').textContent=`${rc?.enabled?'Enabled':'Disabled'} · ${rc?.owner||'APP'} · ${rc?.reason||'Waiting'}${rc?.centered?' · Dial acknowledged':' · Center S1 before movement'}`;
 $('rcChannels').textContent=Object.entries(rc?.channels||{}).map(([ch,v])=>`CH${ch}: ${v}`).join('   ')||'No RC channel telemetry';
 const roles=[['rcSelector','selector_channel'],['rcDial','dial_channel'],['rcGuard','guard_channel'],['rcRelease','release_channel']];
 if(rc?.mapping&&!$('rcPanel').dataset.mappingLoaded){
  for(const [id,key]of roles)$(id).value=rc.mapping[key];
  $('rcPanel').dataset.mappingLoaded='yes';
 }
}
$('watch').onclick=()=>command('detection_set',{enabled:!state?.detection?.enabled,auto_resume:true});
$('appRestore').onclick=()=>command('app_restore');
function configureRC(enabled){
 const mapping={selector_channel:Number($('rcSelector').value),dial_channel:Number($('rcDial').value),guard_channel:Number($('rcGuard').value),release_channel:Number($('rcRelease').value)};
 command('rc_configure',{enabled,mapping,confirm:true});
}
$('rcEnable').onclick=()=>configureRC(true);
$('rcDisable').onclick=()=>configureRC(false);
$('exportStatus').onclick=()=>{
 if(!state)return notice('Connect to Pi before saving diagnostics',true);
 const report={captured_at:new Date().toISOString(),status_received_at:stateReceivedAt,ground_version:'2.0.1',status:state};
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download=`field-station-status-${Date.now()}.json`;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 notice('Saved latest polled status; contains mission coordinates and telemetry. No flight command sent.');
};
for(const panel of document.querySelectorAll('details[id]')){
 try{const saved=localStorage.getItem('field-panel-'+panel.id);if(saved!==null)panel.open=saved==='open';}catch{}
 panel.addEventListener('toggle',()=>{try{localStorage.setItem('field-panel-'+panel.id,panel.open?'open':'closed');}catch{}});
}
