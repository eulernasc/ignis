import {getAuth, initializeAuth, inMemoryPersistence, createUserWithEmailAndPassword, deleteUser, updatePassword, reauthenticateWithCredential, EmailAuthProvider, setPersistence, browserSessionPersistence, signInWithEmailAndPassword, signOut}
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {initializeApp, deleteApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {doc, getDocFromServer, getDocsFromServer, collection, setDoc, updateDoc}
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

export async function loginHash(login){
  const value=String(login||'').trim().toLowerCase();
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
}

export function createIgnisAuth(app,db){
  const auth=getAuth(app);
  async function loadProfile(user){
    if(!user)throw new Error('Autenticação necessária.');
    const snap=await getDocFromServer(doc(db,'ignis_profiles',user.uid));
    const p=snap.exists()?snap.data():null;
    if(!p||p.active!==true||!p.login||!['adm','admin','usuario'].includes(p.role)){
      throw new Error('Conta sem acesso ativo ao IGNIS.');
    }
    return {id:p.login,nome:p.nome||p.login,role:p.role,perms:Array.isArray(p.perms)?p.perms:[],uid:user.uid,mustChangePassword:p.mustChangePassword===true};
  }
  async function login(username,password,emailHint=''){
    const normalized=String(username||'').trim().toLowerCase();
    if(!normalized||!password)throw new Error('Informe usuário e senha.');
    const hash=await loginHash(normalized);
    const alias=await getDocFromServer(doc(db,'ignis_auth_aliases',hash));
    let remembered='';try{remembered=localStorage.getItem('ignis_auth_email_'+hash)||'';}catch(e){}
    const email=alias.exists()?String(alias.data().email||''):String(emailHint||remembered||(normalized.includes('@')?normalized:'')).trim();
    if(!email){const e=new Error('Esta conta usa e-mail próprio. Informe o e-mail já cadastrado no Firebase.');e.code='IGNIS_EMAIL_REQUIRED';throw e;}
    await setPersistence(auth,browserSessionPersistence);
    let credential;
    try{credential=await signInWithEmailAndPassword(auth,email,password);}
    catch(e){if(!alias.exists()&&remembered&&!emailHint&&e.code==='auth/invalid-credential'){try{localStorage.removeItem('ignis_auth_email_'+hash);}catch(_){}const err=new Error('Confirme o e-mail cadastrado no Firebase.');err.code='IGNIS_EMAIL_REQUIRED';throw err;}throw e;}
    try{
      const profile=await loadProfile(credential.user);
      const legacy=credential.user.uid.startsWith('ignis_');
      const identityMatches=legacy?hash.startsWith(credential.user.uid.slice(6)):
        String(credential.user.email||'').toLowerCase()===normalized;
      if(profile.id!==normalized||!identityMatches)throw new Error('O login não corresponde à conta autenticada.');
      if(!alias.exists()){try{localStorage.setItem('ignis_auth_email_'+hash,email);}catch(e){}}
      return profile;
    }catch(e){await signOut(auth);throw e;}
  }
  async function restore(){
    await auth.authStateReady();
    if(!auth.currentUser)return null;
    try{return await loadProfile(auth.currentUser);}
    catch(e){await signOut(auth);throw e;}
  }
  // A autenticação auxiliar nunca substitui a sessão principal do ADM Master.
  async function createAccount({login,nome,role,perms,password}){
    const master=await loadProfile(auth.currentUser);
    if(master.role!=='adm')throw new Error('Somente o ADM Master pode criar usuários.');
    login=String(login||'').trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)||String(password||'').length<8||
       !['admin','usuario'].includes(role)||!Array.isArray(perms))throw new Error('Dados de cadastro inválidos.');
    const profiles=await getDocsFromServer(collection(db,'ignis_profiles'));
    if(profiles.docs.some(d=>String(d.data().login||'').toLowerCase()===login))
      throw new Error('Este login já está cadastrado.');
    const secondary=initializeApp(app.options,'ignis-provision-'+crypto.randomUUID());
    let secondaryAuth,created;
    try{
      secondaryAuth=initializeAuth(secondary,{persistence:inMemoryPersistence});
      created=(await createUserWithEmailAndPassword(secondaryAuth,login,password)).user;
      const ref=doc(db,'ignis_profiles',created.uid);
      const profile={login,nome:String(nome||login),role,perms:[...new Set(perms)],active:true,mustChangePassword:true};
      try{
        await setDoc(ref,profile);
      }catch(writeError){
        // Em falha ambígua, confirmar o estado antes de apagar a conta.
        let snapshot;
        try{snapshot=await getDocFromServer(ref);}
        catch(_){throw new Error('Não foi possível confirmar o perfil na nuvem. Verifique o cadastro no Firebase antes de repetir.');}
        if(!snapshot.exists()){
          try{await deleteUser(created);}catch(_){throw new Error('Cadastro incompleto. O perfil não foi salvo e a conta precisa ser revisada no Firebase.');}
          throw writeError;
        }
        const saved=snapshot.data();
        if(saved.login!==login||saved.role!==role||saved.active!==true||saved.mustChangePassword!==true)
          throw new Error('Perfil criado com dados divergentes. Verifique no Firebase.');
      }
      return {uid:created.uid,login};
    }finally{
      if(secondaryAuth)try{await signOut(secondaryAuth);}catch(_){}
      await deleteApp(secondary);
    }
  }
  async function changeFirstPassword(currentPassword,newPassword){
    const user=auth.currentUser;
    const profile=await loadProfile(user);
    if(!profile.mustChangePassword)return profile;
    if(!user.email||!currentPassword||typeof newPassword!=='string'||newPassword.length<8||newPassword===currentPassword)
      throw new Error('Informe uma nova senha válida e diferente da atual.');
    await reauthenticateWithCredential(user,EmailAuthProvider.credential(user.email,currentPassword));
    await updatePassword(user,newPassword);
    try{
      await updateDoc(doc(db,'ignis_profiles',user.uid),{mustChangePassword:false});
      const updated=await loadProfile(user);
      if(updated.mustChangePassword)throw new Error('Alteração ainda não confirmada.');
      return updated;
    }catch(cause){
      const error=new Error('A senha foi alterada, mas não foi possível confirmar o primeiro acesso. Use a nova senha como senha atual para tentar novamente.');
      error.passwordChanged=true;throw error;
    }
  }
  return {login,restore,createAccount,changeFirstPassword,logout:()=>signOut(auth),auth};
}
