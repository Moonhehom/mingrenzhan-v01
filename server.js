const express = require("express");
const http = require("http");
const path = require("path");
const WebSocket = require("ws");
const crypto = require("crypto");

const app = express();
app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (req, res) => res.json({ ok: true, rooms: rooms.size, uptime: process.uptime() }));
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;
const SIZE = 15;
const COLORS = ["#f3b64b", "#63c7e8", "#ed7182", "#9c86e8", "#78c98b"];
const ROSTER = [
  { id:"cao", name:"曹操", title:"乱世枭雄", skill:"曹操核弹", desc:"棋子达到30颗后可清空棋盘。", style:"chinese" },
  { id:"zhuge", name:"诸葛亮", title:"卧龙", skill:"草船借箭", desc:"选择一颗敌方棋子，将其转化为己方棋子。", style:"chinese" },
  { id:"qin", name:"秦始皇", title:"始皇帝", skill:"书同文", desc:"选择一颗敌方棋子，将其变为中立棋子。", style:"chinese" },
  { id:"sunzi", name:"孙武", title:"兵圣", skill:"兵者诡道", desc:"选择一颗己方棋子与一个空位交换位置。", style:"chinese" },
  { id:"kongzi", name:"孔子", title:"至圣先师", skill:"有教无类", desc:"选择一颗敌方棋子，使其成为中立棋子。", style:"chinese" },
  { id:"wang", name:"王阳明", title:"心学宗师", skill:"格物致知", desc:"以己方棋子为中心，在八个方向最近棋子的对称位置尝试生成棋子。", style:"chinese" },
  { id:"napoleon", name:"拿破仑", title:"法兰西皇帝", skill:"远征", desc:"选择己方棋子，再选择直线方向的空位进行突进。", style:"western" },
  { id:"leo", name:"达芬奇", title:"文艺复兴巨匠", skill:"万能工坊", desc:"将一个小范围地形改造成机械遗迹。", style:"western" },
  { id:"einstein", name:"爱因斯坦", title:"相对论", skill:"时空置换", desc:"交换己方两颗棋子的位置。", style:"western" },
  { id:"wukong", name:"孙悟空", title:"齐天大圣", skill:"身外化身", desc:"在相邻空位生成一颗临时分身棋子。", style:"chinese" },
  { id:"poseidon", name:"波塞冬", title:"海洋之神", skill:"海神怒涛", desc:"将选定区域变为海洋，并推动其中棋子。", style:"greek" },
  { id:"thor", name:"托尔", title:"雷霆之神", skill:"诸神黄昏", desc:"清除选定位置周围一格范围内的棋子。", style:"norse" }
];

const rooms = new Map();
function code() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }
function freshRoom(id) {
  return { id, board:Array.from({length:SIZE},()=>Array(SIZE).fill(null)),
    terrain:Array.from({length:SIZE},()=>Array.from({length:SIZE},()=>Math.random()<0.23?"sea":"land")),
    players:[], turn:0, phase:"lobby", currentHero:null, skillUsed:false, log:["房间已创建，等待玩家加入。"], winner:null };
}
function pub(room) {
  return { id:room.id, board:room.board, terrain:room.terrain, players:room.players.map(p=>({id:p.id,name:p.name,color:p.color,seat:p.seat,connected:!!p.ws})),
    turn:room.turn, phase:room.phase, currentHero:room.currentHero, skillUsed:room.skillUsed, log:room.log.slice(-8), winner:room.winner, roster:ROSTER };
}
function broadcast(room) {
  const msg = JSON.stringify({type:"state", state:pub(room)});
  room.players.forEach(p=>{ if(p.ws && p.ws.readyState===WebSocket.OPEN) p.ws.send(msg); });
}
function say(room, message) { room.log.push(message); room.log=room.log.slice(-20); }
function player(room, ws) { return room.players.find(p=>p.ws===ws); }
function current(room) { return room.players[room.turn % room.players.length]; }
function beginTurn(room) {
  if (!room.players.length) return;
  room.phase="playing";
  room.currentHero=ROSTER[Math.floor(Math.random()*ROSTER.length)];
  room.skillUsed=false;
  say(room, `${current(room).name} 抽到了 ${room.currentHero.name} · ${room.currentHero.skill}`);
}
function countPieces(room) { return room.board.flat().filter(Boolean).length; }
function winnerAt(board, x, y, pid) {
  const dirs=[[1,0],[0,1],[1,1],[1,-1]];
  for(const [dx,dy] of dirs) {
    let n=1;
    for(const s of [-1,1]) {
      let a=x+dx*s,b=y+dy*s;
      while(a>=0&&a<SIZE&&b>=0&&b<SIZE&&board[b][a]&&board[b][a].owner===pid){n++;a+=dx*s;b+=dy*s;}
    }
    if(n>=5) return true;
  }
  return false;
}
function nextTurn(room) {
  if(room.winner) return;
  room.turn=(room.turn+1)%room.players.length;
  beginTurn(room);
}
function fail(ws,msg){ws.send(JSON.stringify({type:"error",message:msg}));}
function validCell(x,y){return Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<SIZE&&y>=0&&y<SIZE;}
function handle(room, ws, msg) {
  const p=player(room,ws);
  if(msg.type==="start") {
    if(!p || room.players[0].id!==p.id) return fail(ws,"只有房主可以开始游戏。");
    if(room.players.length<4) return fail(ws,"至少需要4名玩家才能开始。");
    if(room.phase!=="lobby") return;
    beginTurn(room); broadcast(room); return;
  }
  if(msg.type==="playAgain") {
    if(!p || room.players[0].id!==p.id) return;
    room.board=Array.from({length:SIZE},()=>Array(SIZE).fill(null));
    room.winner=null; room.turn=0; room.phase="playing";
    room.terrain=Array.from({length:SIZE},()=>Array.from({length:SIZE},()=>Math.random()<0.23?"sea":"land"));
    beginTurn(room); broadcast(room); return;
  }
  if(!p || room.phase!=="playing" || current(room).id!==p.id || room.winner) return fail(ws,"现在还不是你的回合。");
  if(msg.type==="skill") {
    if(room.skillUsed) return fail(ws,"本回合已经释放过技能。");
    const hero=room.currentHero;
    const x=msg.x,y=msg.y,x2=msg.x2,y2=msg.y2;
    const target=validCell(x,y)?room.board[y][x]:null;
    let changed=false;
    switch(hero.id) {
      case "cao":
        if(countPieces(room)<30) return fail(ws,"曹操核弹需要场上至少30颗棋子。");
        room.board=Array.from({length:SIZE},()=>Array(SIZE).fill(null));
        say(room,"☢ 曹操核弹！棋盘被彻底清空！");
        changed=true; break;
      case "zhuge":
        if(!target || target.owner===p.id) return fail(ws,"请选择一颗敌方棋子。");
        target.owner=p.id; target.color=p.color; target.temp=false; say(room,"草船借箭：一颗敌方棋子倒戈！"); changed=true; break;
      case "qin":
      case "kongzi":
        if(!target || target.owner===p.id) return fail(ws,"请选择一颗敌方棋子。");
        target.owner="neutral"; target.color="#d6d0bd"; say(room,hero.id==="qin"?"书同文：棋子归于中立。":"有教无类：棋子暂时中立。"); changed=true; break;
      case "wang": {
        if(!target || target.owner!==p.id) return fail(ws,"请选择一颗己方棋子作为中心。");
        let made=0;
        for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
          if(!dx&&!dy) continue;
          let a=x+dx,b=y+dy;
          while(validCell(a,b)&&!room.board[b][a]) { a+=dx;b+=dy; }
          if(validCell(a,b)) {
            let sx=x-(a-x), sy=y-(b-y);
            if(validCell(sx,sy)&&!room.board[sy][sx]) { room.board[sy][sx]={owner:p.id,color:p.color}; made++; }
          }
        }
        if(!made) return fail(ws,"没有可生成棋子的对称空位。");
        say(room,`格物致知：生成了 ${made} 颗对称棋子。`); changed=true; break;
      }
      case "wukong":
        if(!validCell(x,y)||room.board[y][x]) return fail(ws,"请选择空位生成分身。");
        room.board[y][x]={owner:p.id,color:p.color,temp:true}; say(room,"身外化身：分身降临！"); changed=true; break;
      case "poseidon":
        if(!validCell(x,y)) return fail(ws,"请选择地形中心。");
        for(let yy=Math.max(0,y-1);yy<=Math.min(SIZE-1,y+1);yy++)
          for(let xx=Math.max(0,x-1);xx<=Math.min(SIZE-1,x+1);xx++) room.terrain[yy][xx]="sea";
        say(room,"海神怒涛：海洋吞没了陆地！"); changed=true; break;
      case "thor":
        if(!validCell(x,y)) return fail(ws,"请选择雷击中心。");
        for(let yy=Math.max(0,y-1);yy<=Math.min(SIZE-1,y+1);yy++)
          for(let xx=Math.max(0,x-1);xx<=Math.min(SIZE-1,x+1);xx++) room.board[yy][xx]=null;
        say(room,"诸神黄昏：雷霆清除了目标区域！"); changed=true; break;
      case "sunzi":
      case "einstein":
      case "napoleon":
        if(!validCell(x,y)||!validCell(x2,y2)) return fail(ws,"请选择两个有效位置。");
        if(!room.board[y][x]||room.board[y][x].owner!==p.id) return fail(ws,"起点必须是己方棋子。");
        if(room.board[y2][x2]) return fail(ws,"终点必须为空位。");
        room.board[y2][x2]=room.board[y][x]; room.board[y][x]=null;
        say(room,hero.id==="napoleon"?"远征：棋子向前推进！":"战术调度：棋子完成位置转移。"); changed=true; break;
      case "leo":
        if(!validCell(x,y)) return fail(ws,"请选择地形中心。");
        for(let yy=Math.max(0,y-1);yy<=Math.min(SIZE-1,y+1);yy++)
          for(let xx=Math.max(0,x-1);xx<=Math.min(SIZE-1,x+1);xx++) room.terrain[yy][xx]="ruin";
        say(room,"万能工坊：机械遗迹拔地而起！"); changed=true; break;
    }
    if(changed){room.skillUsed=true; broadcast(room);} return;
  }
  if(msg.type==="place") {
    const {x,y}=msg;
    if(!validCell(x,y)||room.board[y][x]) return fail(ws,"这个位置不能落子。");
    room.board[y][x]={owner:p.id,color:p.color};
    say(room,`${p.name} 落子。`);
    if(winnerAt(room.board,x,y,p.id)){room.winner=p.id;room.phase="finished";say(room,`🏆 ${p.name} 五子连珠，获得胜利！`);}
    else nextTurn(room);
    broadcast(room); return;
  }
}
wss.on("connection", ws=>{
  ws.on("message", raw=>{
    let msg; try{msg=JSON.parse(raw);}catch{return fail(ws,"消息格式错误。");}
    if(msg.type==="create") {
      if(!msg.name?.trim()) return fail(ws,"请输入昵称。");
      let id=code(); while(rooms.has(id)) id=code();
      const room=freshRoom(id);
      const p={id:crypto.randomUUID(),name:String(msg.name).slice(0,12),color:COLORS[0],seat:0,ws};
      room.players.push(p); rooms.set(id,room); ws.roomId=id; ws.send(JSON.stringify({type:"joined",playerId:p.id,roomId:id})); broadcast(room); return;
    }
    if(msg.type==="join") {
      const room=rooms.get(String(msg.roomId||"").toUpperCase());
      if(!room) return fail(ws,"房间不存在。");
      if(room.phase!=="lobby") return fail(ws,"游戏已经开始，暂不允许中途加入。");
      if(room.players.length>=5) return fail(ws,"房间已满，最多5人。");
      if(!msg.name?.trim()) return fail(ws,"请输入昵称。");
      const p={id:crypto.randomUUID(),name:String(msg.name).slice(0,12),color:COLORS[room.players.length],seat:room.players.length,ws};
      room.players.push(p); ws.roomId=room.id; ws.send(JSON.stringify({type:"joined",playerId:p.id,roomId:room.id})); say(room,`${p.name} 加入了房间。`); broadcast(room); return;
    }
    const room=rooms.get(ws.roomId);
    if(room) handle(room,ws,msg);
  });
  ws.on("close",()=>{
    const room=rooms.get(ws.roomId); if(!room)return;
    const p=player(room,ws); if(p){p.ws=null;say(room,`${p.name} 断开连接。`);broadcast(room);}
    if(room.players.every(x=>!x.ws)) rooms.delete(room.id);
  });
});
server.listen(PORT,"0.0.0.0",()=>console.log(`名人战 v0.1 running at http://localhost:${PORT}`));
