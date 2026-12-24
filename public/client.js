let socket, myId=null, roomId=null, state=null, pendingSkill=false, skillStep=0, skillFirst=null;
const $=id=>document.getElementById(id);
function connect(){socket=new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host);
 socket.onopen=()=>{$("connection").textContent="已连接";$("connection").style.color="#78c98b"};
 socket.onclose=()=>{$("connection").textContent="连接中断";$("connection").style.color="#ed7182"};
 socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.type==="joined"){myId=m.playerId;roomId=m.roomId;$("lobby").classList.add("hidden");$("game").classList.remove("hidden");$("roomLabel").textContent=roomId;toast("成功进入房间 "+roomId)}else if(m.type==="state"){state=m.state;render()}else if(m.type==="error")toast(m.message)};
}
function send(obj){if(socket&&socket.readyState===1)socket.send(JSON.stringify(obj))}
function toast(t){$("toast").textContent=t;$("toast").classList.add("show");clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2400)}
$("createBtn").onclick=()=>{connect();const n=$("createName").value.trim()||"玩家1";socket.addEventListener("open",()=>send({type:"create",name:n}),{once:true})};
$("joinBtn").onclick=()=>{const id=$("roomCode").value.trim().toUpperCase();if(id.length!==6)return toast("请输入6位房间邀请码");connect();const n=$("joinName").value.trim()||"玩家";socket.addEventListener("open",()=>send({type:"join",roomId:id,name:n}),{once:true})};
$("copyRoom").onclick=()=>navigator.clipboard?.writeText(roomId).then(()=>toast("邀请码已复制："+roomId)).catch(()=>toast("房间邀请码："+roomId));
$("startBtn").onclick=()=>send({type:"start"});
$("restartBtn").onclick=()=>send({type:"playAgain"});
$("skillBtn").onclick=()=>{if(!state)return;pendingSkill=true;skillStep=0;skillFirst=null;toast("请在棋盘上选择技能目标")};
function isMineTurn(){return state&&state.players[state.turn%state.players.length]?.id===myId}
function render(){
 const players=$("players");players.innerHTML="";
 state.players.forEach((p,i)=>{const d=document.createElement("div");d.className="player"+(state.players[state.turn%state.players.length]?.id===p.id&&state.phase==="playing"?" active":"");d.innerHTML=`<i class="player-color" style="background:${p.color};color:${p.color}"></i><b>${esc(p.name)}</b><small>${p.connected?"在线":"离线"}${i===0?" · 房主":""}</small>`;players.appendChild(d)});
 $("playerCount").textContent=state.players.length+"/5";
 const me=state.players.find(p=>p.id===myId),host=state.players[0]?.id===myId;
 $("startBtn").classList.toggle("hidden",!(host&&state.phase==="lobby"));
 $("startBtn").disabled=state.players.length<4;
 $("restartBtn").classList.toggle("hidden",!(host&&state.phase==="finished"));
 const turn=state.players[state.turn%state.players.length];$("turnName").textContent=turn?turn.name:"等待开战";
 $("turnHint").textContent=state.phase==="lobby"?"至少4位玩家，房主即可开始":state.phase==="finished"?"本局已经结束":(isMineTurn()?"轮到你了，发动技能或落子！":"等待对手行动");
 $("boardState").textContent=state.phase==="lobby"?"等待开战":state.phase==="finished"?"战局结束":(isMineTurn()?"你的回合":"对手回合");
 const hero=state.currentHero;
 $("heroName").textContent=hero?.name||"等待名人降临";$("heroTitle").textContent=hero?.title||"—";$("skillName").textContent=hero?.skill||"专属技能";$("skillDesc").textContent=hero?.desc||"游戏开始后，每回合随机抽取一位名人。";$("heroPortrait").textContent=hero?.name?.slice(0,1)||"?";
 $("skillBtn").disabled=!(state.phase==="playing"&&isMineTurn()&&!state.skillUsed);$("skillBtn").textContent=state.skillUsed?"本回合已释放":"释放技能";
 $("skillStatus").textContent=state.skillUsed?"技能已使用，继续落子":"每回合可免费释放一次技能";
 const board=$("board");board.innerHTML="";
 for(let y=0;y<15;y++)for(let x=0;x<15;x++){
   const c=document.createElement("button");c.className="cell "+(state.terrain[y][x]||"land");c.type="button";c.title=`${x+1}, ${y+1}`;
   const piece=state.board[y][x];if(piece){const s=document.createElement("span");s.className="stone"+(piece.owner==="neutral"?" neutral":"")+(piece.temp?" temp":"");s.style.background=piece.color;s.style.color=piece.color;c.appendChild(s)}
   c.onclick=()=>cellClick(x,y);board.appendChild(c);
 }
 $("log").innerHTML=state.log.slice().reverse().map(x=>`<div class="log-line">${esc(x)}</div>`).join("");
}
function cellClick(x,y){
 if(!state||!isMineTurn()||state.phase!=="playing")return;
 if(pendingSkill){const hero=state.currentHero;let needsTwo=["sunzi","einstein","napoleon"].includes(hero.id);
   if(needsTwo&&skillStep===0){skillFirst={x,y};skillStep=1;toast("请选择技能的目标位置");return}
   send({type:"skill",x:skillFirst?skillFirst.x:x,y:skillFirst?skillFirst.y:y,x2:x,y2:y});pendingSkill=false;return;
 }
 send({type:"place",x,y});
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
