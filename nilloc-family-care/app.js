/* NILLOC Family Care frontend. Configure the two Supabase values below before use. */
const SUPABASE_URL = 'https://mrzwoljqgcabtohtsucb.supabase.co/';
const SUPABASE_ANON_KEY = 'sb_publishable_266Le3KjlKL0ZCmmUiizUg_SYsql8uB';
const sbReady = window.supabase && SUPABASE_URL.startsWith('https://') && !SUPABASE_URL.includes('YOUR_') && !SUPABASE_ANON_KEY.includes('YOUR_');
const db = sbReady ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const $ = (id) => document.getElementById(id);
let authMode = 'signup';
let currentUser = null;
let currentProfile = null;
let pendingProfilePhoto = null;
let flyerBlob = null;
let flyerPhotoFile = null;
let authBusy = false;
const BENEFITS = [
  'Weekly blood pressure check', 'Complimentary NiCaS heart assessment',
  'Monthly blood sugar check', 'Priority service at NILLOC',
  '5% discount on eligible services', 'Monthly nurse WhatsApp check-in',
  'Saturday NILLOC Walk Club, 6:00 a.m. – East Legon', 'NILLOC T-shirt and welcome pack'
];
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2800)}
function show(id){$(id).classList.remove('hidden')};function hide(id){$(id).classList.add('hidden')}
function requireConfig(){if(!db){toast('Connect your Supabase project first. See SETUP.md.');return false}return true}
function showAuth(mode='signup'){
  authMode=mode;show('auth');hide('welcome');hide('benefits');hide('membership');
  $('authTitle').textContent=mode==='signup'?'Create your account':'Welcome back';
  $('authSubtitle').textContent=mode==='signup'?'Register for your Bronze membership.':'Log in to your NILLOC Family Care account.';
  $('authSubmit').textContent=mode==='signup'?'Create Bronze account':'Log in';
  $('fullName').parentElement.classList.toggle('hidden',mode==='login');
  $('fullName').required=mode==='signup';$('phoneLabel').classList.toggle('hidden',mode==='login');
  $('forgotPassword').classList.toggle('hidden',mode!=='login');
  $('password').setAttribute('autocomplete',mode==='signup'?'new-password':'current-password');
  $('password').setAttribute('minlength',mode==='signup'?'8':'1');$('authMessage').textContent='';
  $('authSwitch').innerHTML=mode==='signup'?'Already registered? <button type="button" class="inline-btn" id="switchMode">Log in</button>':'New to NILLOC Family Care? <button type="button" class="inline-btn" id="switchMode">Create account</button>';
  $('auth').scrollIntoView({behavior:'smooth',block:'start'});
}
$('heroJoin').onclick=()=>showAuth('signup');$('bandJoin').onclick=()=>showAuth('signup');$('navLogin').onclick=()=>showAuth('login');
$('authSwitch').addEventListener('click',e=>{if(e.target.id==='switchMode')showAuth(authMode==='signup'?'login':'signup')});
$('authForm').addEventListener('submit',async e=>{
  e.preventDefault();if(authBusy||!requireConfig())return;
  const email=$('email').value.trim().toLowerCase(),password=$('password').value,submit=$('authSubmit');
  authBusy=true;submit.disabled=true;$('authMessage').textContent='Please wait…';
  try{
    if(authMode==='signup'){
      const full_name=$('fullName').value.trim(),whatsapp=$('phone').value.trim();
      const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name,whatsapp}}});if(error)throw error;
      if(data.session){await loadSession(data.session)}else{$('authMessage').textContent='Account created. Check your email to confirm your address, then return here to log in.';showAuth('login');$('email').value=email;$('authMessage').textContent='Account created. Check your email to confirm your address, then log in.'}
    }else{
      const {data,error}=await db.auth.signInWithPassword({email,password});if(error)throw error;
      if(!data.session)throw new Error('Login succeeded but no active session was returned. Please try again.');
      await loadSession(data.session);
    }
  }catch(err){$('authMessage').textContent=authErrorMessage(err)}finally{authBusy=false;submit.disabled=false}
});
function authErrorMessage(err){const m=String(err?.message||'Unable to complete this request.');if(/invalid login credentials/i.test(m))return 'Email or password is incorrect. Check both and try again, or use “Forgot password?”.';if(/email not confirmed/i.test(m))return 'Please confirm your email using the link sent to your inbox, then log in.';if(/user already registered/i.test(m))return 'This email already has an account. Choose Log in instead.';return m}
$('forgotPassword').onclick=async()=>{if(!requireConfig())return;const email=$('email').value.trim().toLowerCase();if(!email){$('authMessage').textContent='Enter your email address first, then choose Forgot password.';return}const b=$('forgotPassword');b.disabled=true;try{const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+window.location.pathname});if(error)throw error;$('authMessage').textContent='If an account exists for this email, a password reset link has been sent. Check your inbox.'}catch(e){$('authMessage').textContent=authErrorMessage(e)}finally{b.disabled=false}};
async function loadSession(session){
  if(!session?.user)throw new Error('No signed-in user was found. Please log in again.');
  currentUser=session.user;
  const {data:profile,error}=await db.from('profiles').select('*').eq('id',currentUser.id).maybeSingle();
  if(error)throw new Error('You are signed in, but your member profile could not be loaded: '+error.message);
  if(!profile)throw new Error('Your login is valid, but your NILLOC profile has not been created yet. Please contact the clinic administrator.');
  currentProfile=profile;hide('welcome');hide('benefits');hide('membership');hide('auth');
  if(['admin','staff'].includes(profile.role)){show('admin');hide('dashboard');await loadAdmin()}else{show('dashboard');hide('admin');renderMember()}
}
async function setAvatarPreview(){
  const img=$('profilePreview');img.src='assets/avatar-placeholder.svg';
  if(!currentProfile?.avatar_path)return;
  const {data,error}=await db.storage.from('member-avatars').createSignedUrl(currentProfile.avatar_path,3600);
  if(error){toast('Could not load your saved photo: '+error.message);return}
  if(data?.signedUrl)img.src=data.signedUrl;
}
function renderMember(){const name=currentProfile.full_name||currentUser.user_metadata?.full_name||'Member';$('memberName').textContent=name.split(' ')[0];$('profileName').textContent=name;$('profileEmail').textContent=currentUser.email;$('memberId').textContent=`Member ID: ${currentProfile.member_code||'Assigned by NILLOC'}`;setAvatarPreview();loadMemberFiles();loadMemberRequests()}
async function savePhotoFile(file){
  if(!file||!file.type.startsWith('image/'))throw new Error('Choose a JPG, PNG or WebP image.');
  if(file.size>5*1024*1024)throw new Error('Profile images must be under 5 MB.');
  const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'');
  const path=`${currentUser.id}/avatar-${Date.now()}.${ext}`;
  const {error:uploadError}=await db.storage.from('member-avatars').upload(path,file,{upsert:true,contentType:file.type});if(uploadError)throw uploadError;
  const {error}=await db.from('profiles').update({avatar_path:path,avatar_url:null}).eq('id',currentUser.id);if(error)throw error;
  currentProfile.avatar_path=path;currentProfile.avatar_url=null;pendingProfilePhoto=null;return path;
}
$('profileUpload').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;if(!f.type.startsWith('image/'))return toast('Please choose an image.');if(f.size>5*1024*1024)return toast('Profile images must be under 5 MB.');pendingProfilePhoto=f;$('profilePreview').src=URL.createObjectURL(f)});
$('saveProfile').onclick=async()=>{if(!requireConfig()||!pendingProfilePhoto)return toast('Choose a profile photo first.');const b=$('saveProfile');b.disabled=true;try{await savePhotoFile(pendingProfilePhoto);toast('Profile photo saved.');renderMember()}catch(e){toast('Photo upload failed: '+e.message)}finally{b.disabled=false}};
$('uploadMemberFile').onclick=async()=>{if(!requireConfig())return;const f=$('memberFile').files[0];if(!f)return toast('Choose a document first.');if(f.size>15*1024*1024)return toast('Files must be under 15 MB.');const path=`${currentUser.id}/${Date.now()}-${safeName(f.name)}`;const {error}=await db.storage.from('member-documents').upload(path,f,{contentType:f.type||'application/octet-stream'});if(error)return toast(error.message);const {error:metaError}=await db.from('member_documents').insert({owner_id:currentUser.id,file_name:f.name,storage_path:path,mime_type:f.type||null,size_bytes:f.size});if(metaError)return toast(metaError.message);$('memberFile').value='';await loadMemberFiles();toast('Document uploaded.')};
function safeName(s){return s.normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100)}
async function loadMemberFiles(){const {data,error}=await db.from('member_documents').select('*').eq('owner_id',currentUser.id).order('created_at',{ascending:false});if(error){$('memberFiles').textContent=error.message;return}$('memberFiles').innerHTML='';if(!data?.length){$('memberFiles').innerHTML='<p class="muted small">No documents uploaded yet.</p>';return}for(const f of data){const row=document.createElement('div');row.className='file-row';const name=document.createElement('span');name.textContent=f.file_name;const actions=document.createElement('span');const rename=document.createElement('button');rename.className='btn btn-outline';rename.textContent='Rename';rename.onclick=async()=>{const next=prompt('Enter a new document name',f.file_name);if(!next?.trim())return;const {error}=await db.from('member_documents').update({file_name:next.trim()}).eq('id',f.id);if(error)toast(error.message);else loadMemberFiles()};const download=document.createElement('button');download.className='btn btn-primary';download.textContent='Download';download.onclick=async()=>{const {data,error}=await db.storage.from('member-documents').createSignedUrl(f.storage_path,60);if(error)return toast(error.message);const a=document.createElement('a');a.href=data.signedUrl;a.download=f.file_name;a.click()};actions.append(rename,download);row.append(name,actions);$('memberFiles').append(row)}}
$('makeFlyer').onclick=async()=>{flyerPhotoFile=pendingProfilePhoto;$('flyerPhotoInput').value='';$('flyerPhotoMessage').textContent='Your saved profile photo will appear on the flyer. You can choose a different one here.';await drawFlyer();show('flyerModal')};$('closeFlyer').onclick=()=>hide('flyerModal');$('flyerModal').addEventListener('click',e=>{if(e.target.id==='flyerModal')hide('flyerModal')});
$('flyerPhotoInput').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;if(!f.type.startsWith('image/')){toast('Choose a JPG, PNG or WebP image.');return}if(f.size>5*1024*1024){toast('Photo must be under 5 MB.');return}flyerPhotoFile=f;try{await savePhotoFile(f);$('flyerPhotoMessage').textContent='Photo saved to your profile and added to the flyer.';renderMember();await drawFlyer()}catch(err){flyerPhotoFile=null;$('flyerPhotoMessage').textContent='Could not save photo: '+err.message;toast('Photo upload failed: '+err.message)}});
function rounded(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
function loadImage(src){return new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=src})}
async function loadFlyerPhoto(){if(flyerPhotoFile){const local=URL.createObjectURL(flyerPhotoFile);const im=await loadImage(local);return {im,local:true,url:local}}if(!currentProfile?.avatar_path)return {im:await loadImage('assets/avatar-placeholder.svg'),local:true};const {data,error}=await db.storage.from('member-avatars').createSignedUrl(currentProfile.avatar_path,300);if(error||!data?.signedUrl)throw new Error(error?.message||'Could not create a secure link for your profile photo.');const response=await fetch(data.signedUrl);if(!response.ok)throw new Error('Could not retrieve your saved profile photo. Please upload it again.');const blob=await response.blob(),url=URL.createObjectURL(blob);return {im:await loadImage(url),local:true,url}}
async function drawFlyer(){const c=$('flyerCanvas'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#f6fbfc';ctx.fillRect(0,0,w,h);ctx.fillStyle='#0B1F33';ctx.fillRect(0,0,w,390);ctx.fillStyle='#01B9CE';ctx.beginPath();ctx.arc(1010,50,280,0,Math.PI*2);ctx.fill();ctx.fillStyle='#0B1F33';ctx.beginPath();ctx.arc(1030,65,225,0,Math.PI*2);ctx.fill();ctx.fillStyle='#01B9CE';ctx.fillRect(0,375,w,15);
 const logo=await loadImage('assets/nilloc-logo.png');if(logo)ctx.drawImage(logo,65,48,365,110);
 ctx.fillStyle='#01B9CE';ctx.font='700 25px Poppins,Arial';ctx.fillText('NILLOC FAMILY CARE',66,225);ctx.fillStyle='#fff';ctx.font='800 69px Anton,Arial';ctx.fillText('I AM A BRONZE',64,305);ctx.fillText('MEMBER',64,370);
 // Member photo with teal ring
 const photoResult=await loadFlyerPhoto();const photo=photoResult.im;ctx.save();ctx.beginPath();ctx.arc(865,280,135,0,Math.PI*2);ctx.clip();if(photo)ctx.drawImage(photo,730,145,270,270);else{ctx.fillStyle='#dceff1';ctx.fillRect(730,145,270,270)}ctx.restore();ctx.strokeStyle='#01B9CE';ctx.lineWidth=13;ctx.beginPath();ctx.arc(865,280,140,0,Math.PI*2);ctx.stroke();if(photoResult.url)URL.revokeObjectURL(photoResult.url);
 ctx.fillStyle='#0B1F33';ctx.font='700 22px Poppins,Arial';ctx.fillText('PROUDLY PART OF THE NILLOC FAMILY',66,445);ctx.fillStyle='#526273';ctx.font='500 20px Poppins,Arial';ctx.fillText('Member:',66,495);ctx.fillStyle='#0B1F33';ctx.font='800 38px Poppins,Arial';wrapText(ctx,currentProfile.full_name||'NILLOC Member',66,545,900,48);
 ctx.fillStyle='#01B9CE';rounded(ctx,65,625,950,5,3);ctx.fillStyle='#0B1F33';ctx.font='800 29px Poppins,Arial';ctx.fillText('YOUR BRONZE MEMBERSHIP BENEFITS',66,690);
 const benefitLines=[['01','Weekly blood pressure check'],['02','Complimentary NiCaS heart assessment'],['03','Monthly blood sugar check'],['04','Priority service at NILLOC'],['05','5% discount on eligible services'],['06','Monthly nurse WhatsApp check-in'],['07','Saturday Walk Club • 6:00 a.m. • East Legon'],['08','NILLOC T-shirt and welcome pack']];
 ctx.font='500 21px Poppins,Arial';benefitLines.forEach((b,i)=>{const col=i<4?0:1,row=i%4,x=68+col*490,y=755+row*91;ctx.fillStyle='#01B9CE';ctx.beginPath();ctx.arc(x+18,y-7,17,0,Math.PI*2);ctx.fill();ctx.fillStyle='#0B1F33';ctx.font='800 15px Poppins,Arial';ctx.fillText(b[0],x+8,y-2);ctx.fillStyle='#263e50';ctx.font='600 19px Poppins,Arial';wrapText(ctx,b[1],x+48,y,420,25)});
 ctx.fillStyle='#EAF8FA';rounded(ctx,65,1130,950,130,18);ctx.fillStyle='#0B1F33';ctx.font='800 26px Poppins,Arial';ctx.fillText('YOUR FAMILY. YOUR HEART. YOUR CARE.',95,1185);ctx.fillStyle='#526273';ctx.font='500 18px Poppins,Arial';ctx.fillText('NILLOC Medical Center  •  East Legon',95,1228);ctx.fillStyle='#01B9CE';ctx.fillRect(65,1288,950,8);ctx.fillStyle='#0B1F33';ctx.font='700 14px Poppins,Arial';ctx.fillText('NILLOC FAMILY CARE  |  BRONZE MEMBER',66,1325);
 flyerBlob=await new Promise(resolve=>c.toBlob(resolve,'image/png'))}
function wrapText(ctx,text,x,y,maxWidth,lineHeight){const words=String(text).split(' ');let line='';for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){ctx.fillText(line,x,y);line=word;y+=lineHeight}else line=test}if(line)ctx.fillText(line,x,y)}
$('downloadFlyer').onclick=async()=>{if(!flyerBlob)await drawFlyer();const url=URL.createObjectURL(flyerBlob);const a=document.createElement('a');a.href=url;a.download=`NILLOC-Bronze-Member-${safeName(currentProfile.full_name||'member')}.png`;a.click();URL.revokeObjectURL(url)};
$('shareFlyer').onclick=async()=>{if(!flyerBlob)await drawFlyer();const file=new File([flyerBlob],`NILLOC-Bronze-Member.png`,{type:'image/png'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:'NILLOC Family Care Bronze Member',text:'I am a Bronze Member of NILLOC Family Care.'})}catch(e){}}else toast('Use Download PNG, then share the image from your device.')};
async function loadMemberRequests(){const {data,error}=await db.from('member_edit_requests').select('id,reason,status,created_at').eq('member_id',currentUser.id).eq('status','pending').order('created_at',{ascending:false});const host=$('memberRequests');host.innerHTML='';if(error){host.textContent=error.message;return}if(!data?.length){host.innerHTML='<p class="muted small">No requests awaiting your response.</p>';return}for(const r of data){const card=document.createElement('div');card.className='request-item';const p=document.createElement('p');p.textContent=r.reason;const approve=document.createElement('button');approve.className='btn btn-primary';approve.textContent='Approve';approve.onclick=()=>respondToRequest(r.id,'approved');const decline=document.createElement('button');decline.className='btn btn-outline';decline.textContent='Decline';decline.onclick=()=>respondToRequest(r.id,'declined');card.append(p,approve,decline);host.append(card)}}
async function respondToRequest(id,status){const {error}=await db.from('member_edit_requests').update({status,member_response_at:new Date().toISOString()}).eq('id',id);if(error)return toast(error.message);await loadMemberRequests();toast(status==='approved'?'Permission approved. NILLOC staff can proceed with the requested change.':'Request declined.')}
async function loadAdmin(){const {data,error}=await db.from('profiles').select('id,full_name,email,whatsapp,member_code,created_at').eq('role','member').order('created_at',{ascending:false});if(error){$('membersTable').innerHTML=`<tr><td colspan="5">${escapeHtml(error.message)}</td></tr>`;return}$('membersTable').innerHTML='';for(const m of data||[]){const tr=document.createElement('tr');tr.innerHTML=`<td>${escapeHtml(m.full_name||'—')}</td><td>${escapeHtml(m.email||'—')}</td><td>${escapeHtml(m.whatsapp||'—')}</td><td>${m.created_at?new Date(m.created_at).toLocaleDateString():''}</td><td><button class="btn btn-outline request-edit">Request edit</button></td>`;tr.querySelector('button').onclick=()=>{ $('requestMemberId').value=m.id;$('requestReason').value='';$('requestMessage').textContent='';show('editModal')};$('membersTable').append(tr)}await loadRequests()}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function loadRequests(){const {data,error}=await db.from('member_edit_requests').select('id,member_id,requested_by,reason,status,created_at,profiles:member_id(full_name)').order('created_at',{ascending:false});if(error){$('requestsList').textContent=error.message;return}$('requestCount').textContent=(data||[]).filter(x=>x.status==='pending').length;$('requestsList').innerHTML='';if(!data?.length){$('requestsList').textContent='No edit requests yet.';return}for(const r of data){const el=document.createElement('div');el.className='request-item';el.innerHTML=`<strong>${escapeHtml(r.profiles?.full_name||'Member')}</strong><p>${escapeHtml(r.reason)}</p><span class="member-pill">${escapeHtml(r.status)}</span>`;if(r.status==='approved'&&currentProfile.role==='admin'){const edit=document.createElement('button');edit.className='btn btn-primary';edit.textContent='Edit member profile';edit.onclick=()=>openApprovedEdit(r.member_id,r.id);el.append(edit)}$('requestsList').append(el)}}
async function openApprovedEdit(memberId,requestId){const {data,error}=await db.from('profiles').select('id,full_name,email,whatsapp').eq('id',memberId).single();if(error)return toast(error.message);const name=prompt('Update member full name',data.full_name||'');if(name===null)return;const phone=prompt('Update WhatsApp number',data.whatsapp||'');if(phone===null)return;const {error:saveError}=await db.from('profiles').update({full_name:name.trim(),whatsapp:phone.trim()}).eq('id',memberId);if(saveError)return toast(saveError.message);const {error:doneError}=await db.from('member_edit_requests').update({status:'completed'}).eq('id',requestId);if(doneError)return toast(doneError.message);await loadAdmin();toast('Approved profile changes saved.')}
$('editRequestForm').onsubmit=async e=>{e.preventDefault();const {error}=await db.from('member_edit_requests').insert({member_id:$('requestMemberId').value,requested_by:currentUser.id,reason:$('requestReason').value.trim()});$('requestMessage').textContent=error?error.message:'Permission request sent to the member.';if(!error){await loadRequests();setTimeout(()=>hide('editModal'),1000)}};$('closeEdit').onclick=()=>hide('editModal');
document.querySelectorAll('.tab').forEach(btn=>btn.onclick=()=>{document.querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));btn.classList.add('active');document.querySelectorAll('.tab-panel').forEach(p=>p.classList.add('hidden'));show(btn.dataset.tab)});
async function logout(){if(db){const {error}=await db.auth.signOut();if(error)return toast('Could not log out: '+error.message)}currentUser=null;currentProfile=null;hide('dashboard');hide('admin');hide('auth');show('welcome');show('benefits');show('membership');toast('You have been logged out.')}$('logout').onclick=logout;$('staffLogout').onclick=logout;
$('year').textContent=new Date().getFullYear();
if(db){db.auth.getSession().then(({data,error})=>{if(error)toast(error.message);if(data?.session)loadSession(data.session).catch(e=>toast(e.message))});db.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'&&session&&!currentUser){setTimeout(()=>loadSession(session).catch(e=>toast(e.message)),0)}else if(event==='SIGNED_OUT'){currentUser=null;currentProfile=null;hide('dashboard');hide('admin');show('welcome');show('benefits');show('membership')}})}else console.info('NILLOC Family Care: add Supabase URL and anon key in app.js.');

// Gentle scroll-in reveals; content remains visible when IntersectionObserver is unavailable.
(function initMotion(){
  document.documentElement.classList.add('motion-ready');
  const targets=document.querySelectorAll('.section-head,.benefit,.join-band>div,.auth-card,.dashboard-head,.profile-panel,.dash-card,.admin-tabs,.table-wrap,.request-item');
  targets.forEach((el,index)=>{el.classList.add('reveal');el.style.transitionDelay=`${Math.min(index%4,3)*65}ms`;});
  if(!('IntersectionObserver' in window)){targets.forEach(el=>el.classList.add('is-visible'));return;}
  const observer=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target);}});},{threshold:.12,rootMargin:'0px 0px -35px 0px'});
  targets.forEach(el=>{if(!el.classList.contains('hidden'))observer.observe(el)});
})();
