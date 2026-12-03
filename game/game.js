/* WORDOPOLIS — words are movement, deeds are letters, and every turn changes the table. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const WORDS = window.WORDOPOLIS_WORDS.words;
  const DICTIONARY = new Set(WORDS);
  const VALUES = window.WORDOPOLIS_WORDS.values;
  const BAG = window.WORDOPOLIS_WORDS.bag;
  const ROUND_LIMIT = 30;
  const AUCTION_INTERVAL = 5;
  // Auctions follow each fifth round; the final round goes straight to standings.
  const AUCTION_ROUNDS = Array.from({length:Math.floor((ROUND_LIMIT-1)/AUCTION_INTERVAL)},(_,i)=>(i+1)*AUCTION_INTERVAL);
  const SETS = {
    CAT: { price:60, color:'#db786e', build:50 },
    MOON: { price:100, color:'#76acd5', build:75 },
    STAR: { price:140, color:'#dfbd5c', build:100 },
    WIND: { price:180, color:'#71b8ac', build:125 },
    LIGHT: { price:220, color:'#b18cc6', build:150 }
  };
  const PERSONALITIES = [
    { name:'You', key:'you', initial:'Y', color:'#68b9ef', role:'Your next big idea' },
    { name:'Lex', key:'lex', initial:'L', color:'#e17669', role:'The strategist' },
    { name:'Vera', key:'vera', initial:'V', color:'#e9c65c', role:'The word whiz' },
    { name:'Milo', key:'milo', initial:'M', color:'#80c79a', role:'The wild card' }
  ];
  // Centres and top-face bounds from assets/board-layout.json, in its 1280 × 720 coordinate system.
  const CENTRES = [[231.619,577.833],[348.299,577.833],[464.98,577.833],[581.66,577.833],[698.34,577.833],[815.02,577.833],[931.701,577.833],[1048.381,577.833],[1048.381,510.908],[1048.381,443.983],[1048.381,377.058],[1048.381,310.132],[1048.381,243.207],[1048.381,176.282],[1048.381,109.357],[931.701,109.357],[815.02,109.357],[698.34,109.357],[581.66,109.357],[464.98,109.357],[348.299,109.357],[231.619,109.357],[231.619,176.282],[231.619,243.207],[231.619,310.132],[231.619,377.058],[231.619,443.983],[231.619,510.908]];
  const SPECS = [
    ['start','START'],['property','C','CAT'],['property','A','CAT'],['fate','FATE'],['property','T','CAT'],['property','M','MOON'],['tax','WORD TAX',75],['property','O','MOON'],['property','O','MOON'],['jail','WORD JAIL'],['property','N','MOON'],['property','S','STAR'],['fate','FATE'],['property','T','STAR'],['property','A','STAR'],['parking','FREE PARKING'],['property','R','STAR'],['property','W','WIND'],['tax','WORD TAX',100],['property','I','WIND'],['property','N','WIND'],['gojail','GO TO JAIL'],['property','D','WIND'],['property','L','LIGHT'],['property','I','LIGHT'],['property','G','LIGHT'],['property','H','LIGHT'],['property','T','LIGHT']
  ];
  const BOARD = SPECS.map(([kind,label,set],index) => ({index,kind,label,set:kind==='property'?set:null,tax:kind==='tax'?set:0,center:CENTRES[index]}));
  const SAVE_KEY = 'wordopolis.table.v2';
  const SHORT_WORDS = WORDS.filter(w => w.length>=3 && w.length<=5);
  const RHYMES = [
    ['CAT',['BAT','FAT','HAT','MAT','PAT','RAT','SAT','THAT','CHAT','FLAT','BRAT']],
    ['LIGHT',['BITE','BRIGHT','FIGHT','FLIGHT','FRIGHT','HEIGHT','KITE','MIGHT','NIGHT','RIGHT','SIGHT','TIGHT','WHITE','WRITE']],
    ['MOON',['SOON','SPOON','TUNE','BALLOON','NOON']],
    ['STAR',['BAR','CAR','FAR','JAR','SCAR','TAR']],
    ['TREE',['BEE','FEE','FLEA','FREE','GLEE','KEY','KNEE','PEA','SEA','SEE','TEA','THREE']],
    ['PLAY',['BAY','CLAY','DAY','GRAY','GREY','HAY','LAY','MAY','PAY','SAY','SPRAY','STAY','SWAY','TRAY','WAY']]
  ];
  let g = null;
  let activeScreen = 'menu';
  let epoch = 0;
  let paused = false;
  let pauseWaiters = [];
  let dialogResolve = null;
  let dialogCleanup = null;
  let toastTimeout = null;
  let soundEnabled = false;
  let audioContext = null;
  let speed = 1;
  let targetDeed = null;
  let rulesReturn = 'menu';
  let dirtyRack = '';

  function random() {
    if (!g) return Math.random();
    let x = g.seed | 0;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    g.seed = x >>> 0;
    return g.seed / 4294967296;
  }
  const pick = array => array[Math.floor(random()*array.length)];
  function shuffle(array) {
    const result = [...array];
    for (let i=result.length-1;i>0;i--) { const j=Math.floor(random()*(i+1)); [result[i],result[j]]=[result[j],result[i]]; }
    return result;
  }
  const money = n => '$'+Math.round(n).toLocaleString('en-US');
  const safe = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const currentPlayer = () => g.players[g.current];
  const owned = id => BOARD.filter(c => c.kind==='property' && g.deeds[c.index].owner===id);
  const complete = (id,set) => BOARD.filter(c => c.set===set).every(c => g.deeds[c.index].owner===id);
  const buildCost = cell => SETS[cell.set].build;
  function worth(p) {
    return p.cash+owned(p.id).reduce((n,c)=>n+SETS[c.set].price+g.deeds[c.index].level*buildCost(c),0);
  }
  function rent(cell) {
    const d=g.deeds[cell.index];
    if(d.owner===null) return 0;
    const base=Math.round(SETS[cell.set].price*.15);
    return base*[1,3,6,10,18][d.level]*(complete(d.owner,cell.set)?2:1);
  }
  function fits(word,letters) {
    const pool=[...letters];
    for(const c of word) {
      let i=pool.indexOf(c);
      if(i<0)i=pool.indexOf('?');
      if(i<0)return false;
      pool.splice(i,1);
    }
    return true;
  }
  function score(word,letters=null) {
    const pool=letters?[...letters]:null;
    let value=0;
    for(const c of word) {
      if(pool) {
        const i=pool.indexOf(c);
        if(i<0){const blank=pool.indexOf('?');if(blank>=0)pool.splice(blank,1);continue;}
        pool.splice(i,1);
      }
      value+=VALUES[c]||0;
    }
    return value;
  }
  function availableWords(hand) { return WORDS.filter(w=>w.length<=hand.length&&fits(w,hand)); }
  function deal(p) {
    let hand=[];
    for(let n=0;n<18;n++) {
      hand=Array.from({length:7},()=>pick(BAG));
      if(availableWords(hand).length>=4) break;
    }
    if(!availableWords(hand).length) {
      hand=pick(SHORT_WORDS).split('');
      while(hand.length<7)hand.push(pick(BAG));
    }
    for(const [i,rare] of g.reserved[p.id].splice(0,4).entries()) {
      const slot=hand.length-1-i;
      hand[Math.max(0,slot)]=rare;
    }
    if(!availableWords(hand).length) {
      const word=pick(WORDS.filter(w=>w.length===3));
      hand.splice(0,3,...word);
    }
    return shuffle(hand);
  }
  function beep(kind='good') {
    if(!soundEnabled)return;
    try {
      audioContext ||= new (window.AudioContext||window.webkitAudioContext)();
      if(audioContext.state==='suspended')audioContext.resume();
      const notes=kind==='bad'?[185,146]:kind==='coin'?[659,880,1108]:[440,554,659];
      notes.forEach((f,i)=>{
        const osc=audioContext.createOscillator(),gain=audioContext.createGain(),t=audioContext.currentTime+i*.065;
        osc.type='sine';osc.frequency.value=f;gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.055,t+.01);gain.gain.exponentialRampToValueAtTime(.0001,t+.18);
        osc.connect(gain);gain.connect(audioContext.destination);osc.start(t);osc.stop(t+.2);
      });
    }catch { soundEnabled=false; }
  }
  function log(message,id=null) {
    g.log.unshift({message,id,round:g.round,turn:g.turnSerial});
    g.log=g.log.slice(0,60);
    renderLog();
    $('status').textContent=message;
  }
  function notify(title,message='',kind='good') {
    clearTimeout(toastTimeout);
    $('toast-title').textContent=title;$('toast-message').textContent=message;$('toast-icon').textContent=kind==='bad'?'!':'✦';
    $('toast').classList.toggle('error',kind==='bad');$('toast').hidden=false;
    beep(kind);
    toastTimeout=setTimeout(()=>$('toast').hidden=true,3600);
  }
  function float(text) {
    $('board-float').textContent=text;$('board-float').classList.remove('animate');
    void $('board-float').offsetWidth;$('board-float').classList.add('animate');
  }
  function save() {
    if(!g||g.phase==='over')return;
    try {localStorage.setItem(SAVE_KEY,JSON.stringify(g));$('save-status').textContent='SAVED ON THIS DEVICE';$('resume-button').hidden=false;}
    catch{$('save-status').textContent='THIS TABLE · SAVING UNAVAILABLE';}
  }
  function loadSaved() {
    try {
      const d=JSON.parse(localStorage.getItem(SAVE_KEY));
      if(d?.version===2&&d.players?.length===4&&d.deeds?.length===28&&['word','between'].includes(d.phase)&&d.round>=1&&d.round<=30&&Number.isInteger(d.current))return d;
    }catch{}
    return null;
  }
  function setPaused(value) {
    paused=value;
    if(!value){const list=pauseWaiters;pauseWaiters=[];list.forEach(r=>r());}
  }
  async function delay(ms,run=epoch) {
    await new Promise(resolve=>setTimeout(resolve,ms/speed));
    while(paused&&run===epoch)await new Promise(resolve=>pauseWaiters.push(resolve));
    return run===epoch;
  }
  function showScreen(name) {
    activeScreen=name;
    for(const key of ['menu','rules','game'])$(key+'-screen').hidden=key!==name;
    if(name==='game'){requestAnimationFrame(resizeBoard);}
  }
  function openDialog(html,onReady=null,closable=true) {
    if($('game-dialog').open)closeDialog(null);
    $('dialog-content').innerHTML=html;
    const promise=new Promise(resolve=>dialogResolve=resolve);
    $('game-dialog').dataset.closable=closable?'yes':'no';
    $('game-dialog').showModal();
    if(onReady)onReady();
    return promise;
  }
  function closeDialog(value=null) {
    if(dialogCleanup){dialogCleanup();dialogCleanup=null;}
    $('game-dialog').close();
    if(dialogResolve){const resolve=dialogResolve;dialogResolve=null;resolve(value);}
  }
  function dialogShell(eyebrow,title,body,actions='',close=true) {
    return `<div class="dialog-body">${close?'<button class="dialog-close" data-close aria-label="Close dialog">×</button>':''}<div class="dialog-eyebrow">${eyebrow}</div><h2 id="dialog-title">${title}</h2>${body}${actions?`<div class="dialog-actions">${actions}</div>`:''}</div>`;
  }
  async function choice(title,text,actions,eyebrow='AT THE TABLE',closable=false) {
    return openDialog(dialogShell(eyebrow,title,`<p>${text}</p>`,actions.map(a=>`<button class="button ${a.gold?'gold':'outline'}" data-answer="${safe(a.value)}">${a.label}</button>`).join(''),closable),()=>{
      $('dialog-content').querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>closeDialog(b.dataset.answer));
    },closable);
  }

  function newGame() {
    epoch++;setPaused(false);closeDialog();targetDeed=null;dirtyRack='';
    $('round-screen').hidden=true;$('over-screen').hidden=true;
    $('game-screen').inert=false;
    const querySeed=Number(new URLSearchParams(location.search).get('seed'));
    g={version:2,seed:(querySeed||Date.now())>>>0||15637,round:1,current:0,phase:'word',turnSerial:1,jackpot:0,
      players:PERSONALITIES.map((p,id)=>({...p,id,cash:1500,pos:0,jailed:false,bankrupt:false,combo:0,words:0,best:'',earned:0,rentPaid:0})),
      deeds:BOARD.map(()=>({owner:null,level:0})),market:{},reserved:[[],[],[],[]],log:[],hand:[],roundWords:[],roundStart:[1500,1500,1500,1500],tradeUsed:false,duelUsed:false,extraPending:false,auctionDone:0,auctionHistory:[],bestWord:'',bestScore:0,stats:{steals:0,duels:0,auctions:0}};
    for(const letter of Object.keys(VALUES))g.market[letter]={price:Math.max(3,VALUES[letter]*4),change:0};
    // First rack teaches movement, high-value letters and the CAT set without a tutorial interruption.
    g.hand=shuffle(['C','A','T','R','E','S','?']);
    showScreen('game');log('A fresh city. Everyone starts with $1,500.');
    log('Your word is your move. Try CAT, STAR, CATER or a word of your own.',0);
    beginTurn(true);
  }
  function resumeGame() {
    const saved=loadSaved();if(!saved){notify('No saved table yet.','Start a fresh game to take your seat.');return;}
    epoch++;setPaused(false);closeDialog();g=saved;targetDeed=null;dirtyRack='';
    $('over-screen').hidden=true;$('game-screen').inert=false;showScreen('game');
    if(g.phase==='between'){renderAll();showRoundSummary();}
    else beginTurn(true);
  }
  async function beginTurn(preserve=false) {
    const run=epoch;if(!g||g.phase==='over')return;
    const p=currentPlayer();
    if(p.bankrupt){finishTurn();return;}
    g.phase='word';g.extraPending=false;targetDeed=null;g.tradeUsed=preserve?g.tradeUsed:false;g.duelUsed=preserve?g.duelUsed:false;
    if(!preserve)g.hand=deal(p);
    $('word-input').value='';dirtyRack='';renderAll();save();
    if(p.id===0) {
      $('word-input').focus({preventScroll:true});
      if(p.jailed)notify('A word is your way out.','Spell a valid rack word, or pay $50 bail.');
    } else {
      if(!await delay(p.id===2?650:1050,run))return;
      await computerTurn(p,run);
    }
  }
  async function submitWord() {
    if(!canAct())return;
    const word=$('word-input').value.toUpperCase().replace(/[^A-Z]/g,'');
    if(word.length<3){notify('A little longer.','Use at least three letters.');$('word-input').focus();return;}
    if(!fits(word,g.hand)){notify('Check your rack.','Use each tile once. A blank can be any letter.','bad');return;}
    g.phase='moving';renderControls();
    await playWord(currentPlayer(),word,epoch);
  }
  function canAct() {return !!g&&g.phase==='word'&&g.current===0&&!g.players[0].bankrupt&&!paused&&!$('game-dialog').open&&activeScreen==='game';}
  async function playWord(p,word,run) {
    if(run!==epoch)return;
    if(!DICTIONARY.has(word)) {
      p.combo=0;g.extraPending=false;p.jailed=true;p.pos=9;
      $('center-word').textContent=word;$('center-word').className='center-word';
      void $('center-word').offsetWidth;$('center-word').classList.add('invalid');
      log(`${p.name} tried ${word}. Invalid word → Word Jail.`,p.id);
      notify('That word landed you in jail.',`${word} is outside the common-word dictionary. Escape with a valid word next turn.`,'bad');
      renderPlayers();renderPieces();renderBoard();
      if(await delay(1300,run))await finishTurn();
      return;
    }
    if(p.jailed){p.jailed=false;log(`${p.name} spelled ${word} out of Word Jail.`,p.id);}
    const coins=score(word,g.hand);p.cash+=coins;p.earned+=coins;p.words++;p.combo++;
    if(word.length>p.best.length)p.best=word;
    if(coins>g.bestScore){g.bestScore=coins;g.bestWord=word;}
    g.roundWords.push({word,coins,id:p.id});
    $('center-word').textContent=word;$('center-word').className='center-word valid';
    $('word-metrics').innerHTML=`<span>${word.length} LETTERS</span><i>→</i><span>${word.length} STEPS</span><i>+</i><span>${money(coins)}</span>`;
    log(`${p.name} played ${word} · ${word.length} steps · +${money(coins)}.`,p.id);beep('coin');float('+'+money(coins));
    if(p.combo>=3){p.combo=0;g.extraPending=true;p.cash+=50;log(`${p.name} made a combo! +$50 and an extra turn.`,p.id);notify('Three words. Twice the opportunity.',`${p.name} earned $50 and a bonus turn.`);}
    if(targetDeed!==null&&p.id===0) {
      const cell=BOARD[targetDeed],d=g.deeds[cell.index];
      if(d.owner!==null&&d.owner!==p.id&&fits(cell.set,word.split(''))) {
        const former=g.players[d.owner].name;d.owner=p.id;g.stats.steals++;
        log(`${p.name} used ${word} to steal ${cell.label} of ${cell.set} from ${former}.`,p.id);
        notify('The perfect steal.',`${cell.label} of ${cell.set} is now yours. Your word contained ${cell.set}.`);
      }
    }
    targetDeed=null;renderPlayers();renderDeeds();renderBoard();
    if(!await delay(450,run))return;
    for(let step=0;step<word.length;step++) {
      p.pos=(p.pos+1)%28;
      if(p.pos===0){p.cash+=200;log(`${p.name} passed START. +$200.`,p.id);float('+$200');beep('coin');}
      renderPieces();renderPlayers();
      if(!await delay(165,run))return;
    }
    if(!await delay(230,run))return;
    await land(p,run);
    if(run!==epoch||g.phase==='over')return;
    if(p.id!==0&&!p.bankrupt){await computerBuild(p,run);}
    if(run!==epoch||g.phase==='over')return;
    await finishTurn();
  }
  async function land(p,run) {
    const cell=BOARD[p.pos];g.phase='action';renderControls();
    switch(cell.kind) {
      case 'property': {
        const d=g.deeds[cell.index],price=SETS[cell.set].price;
        if(d.owner===null) {
          if(p.id===0) {
            const response=await openDialog(deedMarkup(cell,true),()=>{
              const buy=$('deed-buy');if(buy)buy.onclick=()=>closeDialog('buy');
              $('deed-skip').onclick=()=>closeDialog('skip');
            },false);
            if(run!==epoch)return;
            if(response==='buy'&&p.cash>=price)purchase(p,cell);
            else log(`${p.name} passed on ${cell.label} of ${cell.set}.`,p.id);
          } else {
            const reserve=p.id===1?110:p.id===2?225:0;
            const hasSet=owned(p.id).some(c=>c.set===cell.set);
            if(p.cash-price>=reserve||hasSet&&p.cash>=price)purchase(p,cell);
            else log(`${p.name} kept their cash. ${cell.label} of ${cell.set} stays open.`,p.id);
          }
        } else if(d.owner!==p.id) {
          const owner=g.players[d.owner],bill=rent(cell);
          transfer(p,bill,owner,'rent');p.rentPaid+=bill;
          log(`${p.name} paid ${money(bill)} rent to ${owner.name} for ${cell.label} of ${cell.set}.`,p.id);
          if(p.id===0)notify('A letter with a landlord.',`${money(bill)} rent to ${owner.name}.`,'bad');
        } else {
          log(`${p.name} landed on their own ${cell.label} of ${cell.set}.`,p.id);
          if(p.id===0&&complete(0,cell.set)&&d.level<4&&p.cash>=buildCost(cell)) {
            const answer=await choice('Room to grow.',`You own all of ${cell.set}. Upgrade ${cell.label} for ${money(buildCost(cell))}? ${d.level===3?'Your fourth upgrade becomes a hotel.':'More houses mean more rent.'}`,[{label:'Build · '+money(buildCost(cell)),value:'build',gold:true},{label:'Keep my cash',value:'skip'}],'YOUR WORD SET');
            if(run!==epoch)return;if(answer==='build')build(p,cell);
          }
        }
        break;
      }
      case 'tax': transfer(p,cell.tax,null,'word tax');log(`${p.name} paid ${money(cell.tax)} Word Tax into the jackpot.`,p.id);if(p.id===0)notify('A few coins for the city.',`${money(cell.tax)} Word Tax goes into Free Parking.`,'bad');break;
      case 'parking': {
        const prize=g.jackpot;g.jackpot=0;p.cash+=prize;log(`${p.name} collected the ${money(prize)} Free Parking jackpot.`,p.id);notify('Park it. Pocket it.',`${p.name} collected ${money(prize)} from the jackpot.`);float('+'+money(prize));break;
      }
      case 'gojail': p.jailed=true;p.pos=9;p.combo=0;g.extraPending=false;log(`${p.name} went straight to Word Jail.`,p.id);if(p.id===0)notify('Go directly to Word Jail.','Your next valid word is your ticket out.','bad');break;
      case 'jail': log(`${p.name} is just visiting Word Jail.`,p.id);break;
      case 'fate': await fateCard(p,run);break;
      case 'start':log(`${p.name} is back at START. A new chapter.`,p.id);break;
    }
    renderAll();
    if(run===epoch)checkGameOver();
  }
  function purchase(p,cell) {
    const price=SETS[cell.set].price;if(p.cash<price||g.deeds[cell.index].owner!==null)return;
    p.cash-=price;g.deeds[cell.index].owner=p.id;
    log(`${p.name} bought ${cell.label} of ${cell.set} for ${money(price)}.`,p.id);
    if(complete(p.id,cell.set)){notify(`${cell.set}. A word worth owning.`,`${p.name} completed the set. Double rent and building unlocked.`);log(`${p.name} completed the ${cell.set} word set!`,p.id);}
    else if(p.id===0)notify('A little piece of the city.',`${cell.label} of ${cell.set} is yours. Collect the whole word to build.`);
    renderAll();
  }
  function build(p,cell) {
    const d=g.deeds[cell.index];if(d.owner!==p.id||!complete(p.id,cell.set)||d.level>=4||p.cash<buildCost(cell))return;
    p.cash-=buildCost(cell);d.level++;
    log(`${p.name} built ${d.level===4?'a hotel':`house ${d.level}`} on ${cell.label} of ${cell.set}. Rent is now ${money(rent(cell))}.`,p.id);
    renderAll();if(p.id===0)beep('coin');
  }
  function transfer(p,amount,recipient=null,reason='fine') {
    if(p.bankrupt)return;
    if(p.cash<amount) {
      for(const c of owned(p.id).sort((a,b)=>g.deeds[b.index].level-g.deeds[a.index].level)) {
        const d=g.deeds[c.index];
        while(d.level>0&&p.cash<amount){d.level--;p.cash+=Math.floor(buildCost(c)/2);log(`${p.name} sold a building to cover ${reason}.`,p.id);}
      }
      for(const c of owned(p.id).sort((a,b)=>SETS[a.set].price-SETS[b.set].price)) {
        if(p.cash>=amount)break;
        const d=g.deeds[c.index];p.cash+=Math.floor(SETS[c.set].price/2)+d.level*Math.floor(buildCost(c)/2);d.owner=null;d.level=0;
        log(`${p.name} sold ${c.label} of ${c.set} back to the bank.`,p.id);
      }
    }
    const paid=Math.min(p.cash,amount);p.cash-=paid;
    if(recipient)recipient.cash+=paid;else g.jackpot+=paid;
    if(paid<amount)bankrupt(p);
  }
  function bankrupt(p) {
    p.cash=0;p.bankrupt=true;p.combo=0;p.jailed=false;
    for(const c of owned(p.id)){g.deeds[c.index].owner=null;g.deeds[c.index].level=0;}
    log(`${p.name} is bankrupt. Their letters return to the city.`,p.id);
    notify(`${p.name} is out of words.`,p.id===0?'Your empire has closed its doors.':'Their remaining deeds are back on the market.','bad');
  }
  function checkGameOver(force=false) {
    if(!g||g.phase==='over')return true;
    if(g.players[0].bankrupt||g.players.slice(1).every(p=>p.bankrupt)||force) {
      g.phase='over';setPaused(false);closeDialog();$('round-screen').hidden=true;renderAll();showGameOver();
      try{localStorage.removeItem(SAVE_KEY);}catch{}$('resume-button').hidden=true;
      return true;
    }
    return false;
  }
  async function finishTurn() {
    if(checkGameOver())return;
    const p=currentPlayer(),run=epoch;
    if(g.extraPending&&!p.bankrupt&&!p.jailed) {
      g.extraPending=false;g.turnSerial++;
      if(await delay(600,run))await beginTurn();
      return;
    }
    let next=g.current+1;
    while(next<4&&g.players[next].bankrupt)next++;
    if(next>=4){g.phase='between';renderAll();save();showRoundSummary();return;}
    g.current=next;g.turnSerial++;
    if(await delay(350,run))await beginTurn();
  }
  async function passTurn() {
    if(!canAct())return;
    const p=currentPlayer();g.phase='moving';p.combo=0;transfer(p,15,null,'pass fee');
    log('You passed. $15 to the jackpot; a new rack next turn.',0);renderAll();
    if(!checkGameOver())await finishTurn();
  }
  function payBail() {
    if(!canAct()||!currentPlayer().jailed||currentPlayer().cash<50)return;
    transfer(currentPlayer(),50,null,'bail');currentPlayer().jailed=false;
    log('You paid $50 bail. Make your move with the same rack.',0);renderAll();if(!checkGameOver())save();
  }

  async function computerTurn(p,run) {
    g.phase='moving';renderControls();
    if(p.jailed&&p.id===3&&p.cash>120){transfer(p,50,null,'bail');p.jailed=false;log('Milo paid $50 bail. Patience was never the plan.',p.id);}
    if(!p.jailed&&g.round>2&&owned(p.id).length&&random()<(p.id===3?.25:.06)) {
      await computerDuel(p,run);
      if(run!==epoch||g.phase==='over')return;
    }
    let choices=availableWords(g.hand);
    if(!choices.length){transfer(p,15,null,'pass fee');p.combo=0;log(`${p.name} passed for a fresh rack.`,p.id);await finishTurn();return;}
    const rank = word => {
      const cell=BOARD[(p.pos+word.length)%28],d=g.deeds[cell.index];
      let n=word.length*3+score(word,g.hand);
      if(p.id===2)n+=score(word,g.hand)*2+( /[QZXJ]/.test(word)?12:0 );
      if(p.id===1) {
        if(cell.kind==='property'&&d.owner===null)n+=35+owned(p.id).filter(c=>c.set===cell.set).length*20;
        if(cell.kind==='property'&&d.owner!==null&&d.owner!==p.id)n-=rent(cell)*.5;
        if(cell.kind==='gojail')n-=60;
      }
      if(p.id===3)n+=random()*32;
      return n;
    };
    choices=choices.map(w=>({w,n:rank(w)})).sort((a,b)=>b.n-a.n);
    const word=choices[0].w;
    // Every rival can use a word-set steal; Milo takes a chance most often.
    const steals=BOARD.filter(c=>c.kind==='property'&&g.deeds[c.index].owner!==null&&g.deeds[c.index].owner!==p.id&&fits(c.set,word.split('')));
    if(steals.length&&(p.id===1||random()<.65)) {
      const c=pick(steals),wasYours=g.deeds[c.index].owner===0;g.deeds[c.index].owner=p.id;g.stats.steals++;
      log(`${p.name} used ${word} to steal ${c.label} of ${c.set}.`,p.id);
      if(wasYours)notify('A rival found the perfect word.',`${p.name} stole your ${c.label} of ${c.set}.`,'bad');
    }
    await playWord(p,word,run);
  }
  async function computerBuild(p,run) {
    const possibilities=owned(p.id).filter(c=>complete(p.id,c.set)&&g.deeds[c.index].level<4&&p.cash>buildCost(c)+(p.id===3?20:190));
    if(possibilities.length){build(p,pick(possibilities));await delay(300,run);}
  }
  function updateMarket() {
    for(const letter of Object.keys(g.market)) {
      const item=g.market[letter],old=item.price;
      item.price=Math.min(80,Math.max(2,old+Math.floor(random()*9)-4));item.change=item.price-old;
    }
    log('The letter market moved. A fresh price for every letter.');
  }
  function showRoundSummary() {
    const ranked=[...g.players].sort((a,b)=>worth(b)-worth(a));
    $('round-title').textContent=`Round ${String(g.round).padStart(2,'0')}, in the books.`;
    $('round-subtitle').textContent=ranked[0].id===0?'Your little empire leads the table. Keep your word.':`${ranked[0].name} leads the city. There is still a word for that.`;
    $('round-ledger').innerHTML=ranked.map((p,i)=>{
      const change=worth(p)-g.roundStart[p.id];
      return `<div class="ledger-row"><span class="ledger-rank">${i+1}.</span><img src="assets/token-${p.key}.png" alt=""><div class="ledger-name">${p.name}<small>${p.bankrupt?'BANKRUPT':`${owned(p.id).length} deeds · ${money(p.cash)} cash`}</small></div><span class="ledger-change ${change<0?'negative':''}">${change>=0?'+':'−'}${money(Math.abs(change))}</span><span class="ledger-wealth">${money(worth(p))}</span></div>`;
    }).join('');
    const best=[...g.roundWords].sort((a,b)=>b.coins-a.coins)[0];
    $('round-highlights').innerHTML=`<div class="highlight-box"><small>WORD OF THE ROUND</small><b>${best?best.word+' · '+money(best.coins):'A quiet turn'}</b></div><div class="highlight-box"><small>FREE PARKING JACKPOT</small><b>${money(g.jackpot)}</b></div><div class="highlight-box"><small>LETTERS CLAIMED</small><b>${g.deeds.filter(d=>d.owner!==null).length} / 20</b></div>`;
    const auction=AUCTION_ROUNDS.includes(g.round);
    $('round-next').textContent=g.round===30?'Thirty rounds. One city. Time to count your empire.':auction?'Five rounds, one rare opportunity. The letter auction opens next.':'Cash + deed prices + building costs = total wealth. New market prices arrive next round.';
    $('next-round').textContent=g.round===30?'Final standings ↗':auction?'Rare letter auction ↗':'Next round ↗';
    $('round-screen').hidden=false;
    $('game-screen').inert=true;
    $('next-round').focus({preventScroll:true});
  }
  async function nextRound() {
    if(!g||g.phase!=='between')return;
    $('next-round').disabled=true;
    const run=epoch;
    if(g.round===ROUND_LIMIT){$('next-round').disabled=false;checkGameOver(true);return;}
    if(AUCTION_ROUNDS.includes(g.round)&&g.auctionDone!==g.round){g.auctionDone=g.round;await rareAuction(run);}
    if(run!==epoch){$('next-round').disabled=false;return;}
    g.round++;g.roundWords=[];g.roundStart=g.players.map(worth);updateMarket();
    g.current=g.players.findIndex(p=>!p.bankrupt);g.turnSerial++;
    $('round-screen').hidden=true;$('next-round').disabled=false;$('game-screen').inert=false;
    await beginTurn();
  }
  function showGameOver() {
    const ranked=[...g.players].sort((a,b)=>Number(a.bankrupt)-Number(b.bankrupt)||worth(b)-worth(a));
    const tied=ranked.filter(p=>!p.bankrupt&&worth(p)===worth(ranked[0]));
    const youWin=ranked[0].id===0&&!g.players[0].bankrupt;
    $('winner-token').src=`assets/token-${ranked[0].key}.png`;$('winner-token').alt=ranked[0].name+' wins';
    $('over-eyebrow').textContent=tied.length>1?'A CITY WORTH SHARING':youWin?'THE CITY HAS A NEW WORDSMITH':'EVERY EMPIRE STARTS WITH A WORD';
    $('over-title').textContent=tied.length>1?'A perfectly matched table.':youWin?'An empire, well spelled.':`${ranked[0].name} had the last word.`;
    $('over-message').textContent=g.players[0].bankrupt?'Your cash ran out, but there is always another rack.':g.round>=30?`Thirty rounds are complete. ${tied.length>1?tied.map(p=>p.name).join(' and ')+' share the win':ranked[0].name+' wins with '+money(worth(ranked[0]))+' in total wealth'}.`:'Three rivals bankrupt. Every corner of the city knows your name.';
    $('final-standings').innerHTML=ranked.map((p,i)=>`<div class="final-player ${i===0?'winner':''}"><span>${i+1}. ${p.name.toUpperCase()}</span><b>${money(worth(p))}</b><small>${p.bankrupt?'BANKRUPT':`${owned(p.id).length} DEEDS · ${money(p.cash)} CASH`}</small></div>`).join('');
    $('final-stats').innerHTML=`<span><b>${g.players[0].words}</b> words played</span><span>Best word <b>${g.players[0].best||'—'}</b></span><span><b>${money(g.players[0].earned)}</b> spelled into coins</span>`;
    $('over-screen').hidden=false;$('game-screen').inert=true;beep(youWin?'coin':'bad');$('play-again').focus({preventScroll:true});
  }

  function resizeBoard() {
    const space=$('board-space'),board=$('board');
    if(!space.clientWidth||!space.clientHeight)return;
    const width=Math.min(space.clientWidth,space.clientHeight*1280/720);
    board.style.width=width+'px';board.style.height=width*720/1280+'px';
  }
  function renderAll() {
    if(!g)return;
    renderPlayers();renderBoard();renderPieces();renderDeeds();renderMarket();renderLog();renderRack();renderControls();
    renderRoundProgress();
    $('turn-counter').textContent='TURN '+String(g.turnSerial).padStart(2,'0');
    $('center-turn').innerHTML=`ROUND ${String(g.round).padStart(2,'0')} <span>•</span> ${g.current===0?'YOUR TURN':currentPlayer().name.toUpperCase()+'’S TURN'}`;
    $('center-jackpot').textContent=money(g.jackpot);
    const p=currentPlayer();
    $('turn-banner').innerHTML=`<span class="live-dot"></span><b>${p.id===0?'Your turn.':p.name+' is thinking.'}</b><span>${p.jailed?'A valid word opens the jail door.':p.id===0?'Make a word. Make a move.':p.role+'.'}</span>`;
    if(g.phase==='word')updateWordFeedback();
    requestAnimationFrame(resizeBoard);
  }
  function renderRoundProgress() {
    const round=Math.min(ROUND_LIMIT,Math.max(1,g.round));
    const label=`Round ${String(round).padStart(2,'0')} / ${ROUND_LIMIT}`;
    $('round-number').textContent=label;
    const progress=$('round-progress');
    progress.setAttribute('aria-valuemax',ROUND_LIMIT);
    progress.setAttribute('aria-valuenow',round);
    progress.setAttribute('aria-valuetext',`${label}. Auctions after rounds ${AUCTION_ROUNDS.join(', ')}. Round ${ROUND_LIMIT}: final standings.`);
    $('round-progress-fill').style.width=(round/ROUND_LIMIT*100)+'%';
    $('round-auction-markers').innerHTML=[...AUCTION_ROUNDS,ROUND_LIMIT].map(marker=>{
      const final=marker===ROUND_LIMIT;
      return `<span class="round-marker ${final?'finish-marker':'auction-marker'} ${marker<=round?'reached':''}" style="left:${marker/ROUND_LIMIT*100}%" title="${final?'Final standings after round '+marker:'Rare letter auction after round '+marker}">${marker}</span>`;
    }).join('');
  }
  function renderPlayers() {
    $('turn-queue').innerHTML=g.players.map(p=>`<span class="turn-token ${p.id===g.current?'active':''} ${p.bankrupt?'bankrupt':''}" role="listitem" aria-label="${p.name}${p.bankrupt?', bankrupt':p.id===g.current?', current turn':''}" ${p.id===g.current?'aria-current="true"':''} style="--player-color:${p.color}"><img src="assets/token-${p.key}.png" alt=""></span>`).join('');
    $('player-panels').innerHTML=g.players.map(p=>`<article class="player-panel ${p.id===g.current?'active':''} ${p.bankrupt?'bankrupt':''}" style="--player-color:${p.color}"><div class="player-info"><img src="assets/token-${p.key}.png" alt="${p.initial} token"><div><h2 class="player-name">${p.name}</h2><p class="player-tag">${p.bankrupt?'OUT OF THE GAME':p.jailed?'IN WORD JAIL':p.role.toUpperCase()}</p></div>${p.id===g.current&&!p.bankrupt?'<span class="turn-pill">'+(p.id===0?'YOUR TURN':'THINKING')+'</span>':''}</div><div class="player-cash">${money(p.cash)}</div><div class="player-stats"><span><b>${owned(p.id).length}</b> deeds</span>${p.jailed&&!p.bankrupt?'<span class="jail-badge" aria-label="In Word Jail">JAIL</span>':''}<span><b>${money(worth(p))}</b> wealth</span></div><div class="combo-track">${[0,1,2].map(i=>`<i class="${i<p.combo?'lit':''}"></i>`).join('')}<span>COMBO ${p.combo}/3</span></div></article>`).join('');
  }
  function renderBoard() {
    $('board-tiles').innerHTML=BOARD.map(cell=>{
      const [x,y]=cell.center,d=g.deeds[cell.index],p=d.owner===null?null:g.players[d.owner];
      const stripe=cell.index<8?'south':cell.index>=14&&cell.index<=21?'north':cell.index<14?'east':'west';
      const label=cell.kind==='property'?`${cell.label} of ${cell.set}. ${p?'Owned by '+p.name+', rent '+money(rent(cell)):money(SETS[cell.set].price)+', unowned'}`:cell.label;
      const symbols={start:'↗',fate:'?',tax:'$',jail:'▥',parking:'✦',gojail:'↶'};
      const text=cell.kind==='property'?`<i class="set-stripe ${stripe}" style="--set-color:${SETS[cell.set].color}"></i><strong class="tile-letter">${cell.label}</strong><span class="tile-sub"><span class="tile-set">${cell.set}</span> · ${money(SETS[cell.set].price)}</span>`:`<span class="special-symbol">${symbols[cell.kind]}</span><span class="special-name">${cell.label}</span><span class="tile-sub">${cell.kind==='start'?'+$200':cell.kind==='tax'?money(cell.tax):cell.kind==='parking'?money(g.jackpot):cell.kind==='fate'?'10s CHALLENGE':cell.kind==='gojail'?'NO START BONUS':'JUST VISITING'}</span>`;
      return `<button class="board-tile ${stripe} ${p?'owned':''} ${currentPlayer().pos===cell.index?'current':''} ${targetDeed===cell.index?'targeted':''}" style="left:${(x-54.204)/12.8}%;top:${(y-31.0905)/7.2}%;width:${108.408/12.8}%;height:${62.181/7.2}%;${p?'--owner:'+p.color+';':''}" data-cell="${cell.index}" aria-label="${label}" title="${label}">${text}${p?'<i class="owner-flag"></i>':''}${d.level?`<img class="tile-building" src="assets/${d.level===4?'hotel-red':'house-green'}.png" alt="${d.level===4?'Hotel':d.level+' houses'}">${d.level<4?`<span class="building-count">${d.level}</span>`:''}`:''}</button>`;
    }).join('');
  }
  function renderPieces() {
    const players=g.players.filter(p=>!p.bankrupt);
    // Board coordinates: shared rows/columns are 48–56 apart, wider than the shrunken images.
    const layouts={
      1:[[0,0]],
      2:[[-28,0],[28,0]],
      3:[[-24,-24],[24,-24],[0,24]],
      4:[[-24,-24],[24,-24],[-24,24],[24,24]]
    };
    $('board-pieces').innerHTML=players.map(p=>{
      const peers=players.filter(q=>q.pos===p.pos),n=peers.indexOf(p);
      const [dx,dy]=layouts[peers.length][n],shared=peers.length>1,scale=shared?(peers.length===2?.7:.55):1;
      const [x,y]=CENTRES[p.pos];
      return `<img class="board-token ${p.id===g.current?'is-active':''}${shared?' is-shared':''}" src="assets/token-${p.key}.png" style="left:${(x+dx)/12.8}%;top:${(y+9+dy)/7.2}%;${shared?'--token-scale:'+scale+';':''}" alt="${p.name}${p.jailed?' in jail':' on '+BOARD[p.pos].label}">`;
    }).join('');
  }
  function renderDeeds() {
    $('set-list').innerHTML=Object.entries(SETS).map(([name,set])=>{
      const cells=BOARD.filter(c=>c.set===name),count=cells.filter(c=>g.deeds[c.index].owner===0).length;
      return `<button class="set-row" data-set="${name}" style="--set-color:${set.color}" aria-label="${name} set, ${count} of ${cells.length} letters owned by you"><span class="set-swatch"></span><span class="set-name">${name}<small>${complete(0,name)?'SET COMPLETE':count+' / '+cells.length+' yours'}</small></span><span class="set-letter-list">${cells.map(c=>{const d=g.deeds[c.index];return `<span class="set-mini ${d.owner!==null?'owned':''}" style="${d.owner!==null?'--owner:'+g.players[d.owner].color:''}">${c.label}</span>`;}).join('')}</span></button>`;
    }).join('');
    $('deed-count').textContent=owned(0).length+' / 20';
    $('portfolio-value').textContent=money(worth(g.players[0])-g.players[0].cash);
  }
  function renderMarket() {
    $('market-list').innerHTML=['Q','Z','X','J','E','A'].map(letter=>{
      const item=g.market[letter];return `<div class="market-item"><span class="market-letter">${letter}</span><div><div class="market-price">${money(item.price)}</div><div class="market-change ${item.change<0?'down':''}">${item.change<0?'▼':'▲'} ${item.change===0?'UNCHANGED':money(Math.abs(item.change))}</div></div></div>`;
    }).join('');
    $('board-ticker').textContent=['Q','Z','X','J'].map(c=>`${c} ${money(g.market[c].price)} ${g.market[c].change<0?'▼':'▲'}`).join('     •     ');
    $('market-note').textContent=g.tradeUsed?'TRADE USED · Your next trade opens next turn.':'One trade per turn. Prices change each round.';
  }
  function renderLog() {
    if(!g)return;
    const ticker=$('event-ticker-text'),message=g.log[0]?.message||'';
    if(ticker.textContent!==message)ticker.textContent=message;
    ticker.title=message;
    $('turn-log').innerHTML=g.log.slice(0,16).map(entry=>`<li><span class="log-dot" style="--player-color:${entry.id===null?'#d8c691':g.players[entry.id].color}"></span><span class="log-text">${safe(entry.message)}<small>ROUND ${String(entry.round).padStart(2,'0')} · TURN ${entry.turn}</small></span></li>`).join('');
  }
  function renderRack() {
    const can=g.current===0&&g.phase==='word'&&!paused;
    const used=[];const pool=g.hand.map((c,i)=>({c,i}));
    for(const c of $('word-input').value.toUpperCase()) {let n=pool.findIndex(t=>t.c===c);if(n<0)n=pool.findIndex(t=>t.c==='?');if(n>=0)used.push(pool.splice(n,1)[0].i);}
    const key=g.hand.join('')+'|'+used.join(',')+'|'+can;
    if(key===dirtyRack)return;dirtyRack=key;
    $('letter-rack').innerHTML=g.hand.map((letter,i)=>`<button class="rack-tile ${used.includes(i)?'selected':''} ${/[QZXJ]/.test(letter)?'rare':''}" type="button" data-letter="${i}" ${!can?'disabled':''} aria-label="${letter==='?'?'Blank, choose any letter':letter+', '+VALUES[letter]+' coins'}${used.includes(i)?', selected':''}" aria-pressed="${used.includes(i)}"><img src="assets/tile-${letter==='?'?'blank':letter.toLowerCase()}.png" alt="${letter==='?'?'Blank':letter}"></button>`).join('');
  }
  function renderControls() {
    const your=g.current===0&&g.phase==='word'&&!paused;
    for(const id of ['word-input','submit-word','clear-word','shuffle-button','pass-button'])$(id).disabled=!your;
    $('bail-button').hidden=!(your&&currentPlayer().jailed);$('bail-button').disabled=currentPlayer().cash<50;
    $('duel-button').disabled=!your||g.duelUsed||currentPlayer().jailed;
    $('trade-button').disabled=!your||g.tradeUsed;
    $('auction-button').disabled=!your;
    const next=Math.ceil(g.round/5)*5;$('auction-round').textContent='R'+next;
    $('auction-button').classList.toggle('ready',g.round%5===0);
    $('rack-label').textContent=g.current===0?(currentPlayer().jailed?'WORD JAIL · SPELL YOUR WAY OUT':'YOUR LETTERS'):currentPlayer().name.toUpperCase()+'’S LETTERS';
    $('steal-status').textContent=targetDeed===null?'A good word can change everything.':`STEAL ${BOARD[targetDeed].label} · Play a word containing ${BOARD[targetDeed].set}. Click the target again to cancel.`;
    $('game-tip').textContent=your?'Type a word + Enter • Click a letter to inspect its deed • ? for rules':'The other players are spelling their moves. Your next rack arrives next round.';
  }
  function updateWordFeedback() {
    if(!g)return;
    const word=$('word-input').value.toUpperCase().replace(/[^A-Z]/g,'');
    const feedback=$('word-feedback');feedback.className='';
    if(word.length>=3&&fits(word,g.hand)&&DICTIONARY.has(word)) {
      const steps=word.length,coins=score(word,g.hand),dest=BOARD[(currentPlayer().pos+steps)%28];
      feedback.textContent=`${steps} steps · +${money(coins)} → ${dest.label}${dest.set?' / '+dest.set:''}`;feedback.className='valid';
      $('center-word').textContent=word;$('center-word').className='center-word valid';
      $('word-metrics').innerHTML=`<span>${steps} STEPS</span><i>+</i><span>${money(coins)}</span><i>→</i><span>${dest.set||dest.label}</span>`;
    }else if(word.length>=3) {
      feedback.textContent=!fits(word,g.hand)?'Those letters are not all in your rack.':'Not in the dictionary. Submitting will send you to jail.';feedback.className='invalid';
      $('center-word').textContent=word;$('center-word').className='center-word invalid';
    }else {
      feedback.textContent='Word length = steps. Letter values = coins.';
      $('center-word').textContent=word||'MAKE YOUR MOVE';$('center-word').className='center-word';
      $('word-metrics').innerHTML='<span>3+ LETTERS</span><i>→</i><span>STEPS + COINS</span>';
    }
    renderRack();
  }

  // Paper deeds expose only the actions available at this moment in the turn.
  function deedMarkup(cell,landing=false) {
    const d=g.deeds[cell.index],set=SETS[cell.set],owner=d.owner===null?'BANK · AVAILABLE':g.players[d.owner].name.toUpperCase()+"’S DEED";
    let actions='';
    if(landing)actions=`<button id="deed-buy" class="button gold" ${g.players[0].cash<set.price?'disabled':''}>Buy deed · ${money(set.price)}</button><button id="deed-skip" class="button outline">Pass for now</button>`;
    return dialogShell('A LITTLE PIECE OF THE CITY',`${cell.label} is for ${cell.set}.`,`<div class="dialog-deed" style="--set-color:${set.color}"><span class="deed-big-letter">${cell.label}</span><div><h3>${owner}</h3><p>Collect ${cell.set.split('').join(' · ')} to complete the word set.<br>${d.level===4?'A red hotel':d.level+' green houses'} on this deed.</p></div></div><div class="deed-numbers"><span>PRICE<b>${money(set.price)}</b></span><span>CURRENT RENT<b>${money(d.owner===null?Math.round(set.price*.15):rent(cell))}</b></span><span>BUILD COST<b>${money(set.build)}</b></span><span>SET SIZE<b>${cell.set.length} letters</b></span></div>`,actions,!landing);
  }

  async function inspectCell(index) {
    if(!g||!canAct())return;
    const cell=BOARD[index];
    if(cell.kind!=='property') {
      const descriptions={start:'Pass this space to collect $200. Your word length determines how far you travel.',fate:'A 10-second challenge: solve an anagram, rhyme or starting letter. Win $100 or pay $50 into the jackpot. Use any letters.',tax:`Pay ${money(cell.tax)} into the Free Parking jackpot.`,jail:'Visiting is free. If you are jailed, a valid word lets you leave and move normally. You may also pay $50 bail.',parking:`The pot is ${money(g.jackpot)}. Land here to collect every coin.`,gojail:'Go straight to Word Jail. No START bonus, and your combo resets.'};
      await choice(cell.label,descriptions[cell.kind],[{label:'Back to my word',value:'close',gold:true}],'AROUND THE BOARD',true);return;
    }
    const d=g.deeds[index];let html=deedMarkup(cell);
    const resale=Math.floor(SETS[cell.set].price/2)+d.level*Math.floor(buildCost(cell)/2);
    let buttons='';
    if(d.owner===0) {
      if(d.level<4)buttons+=`<button class="button gold" id="inspect-build" ${!complete(0,cell.set)||g.players[0].cash<buildCost(cell)?'disabled':''}>${d.level===3?'Build hotel':'Build house'} · ${money(buildCost(cell))}</button>`;
      buttons+=`<button class="button outline" id="inspect-sell">Sell deed · ${money(resale)}</button>`;
    } else if(d.owner!==null)buttons+=`<button class="button gold" id="inspect-steal">${targetDeed===index?'Cancel target':'Target a steal'} ↶</button>`;
    buttons+='<button class="button outline" data-close>Back to my word</button>';
    const note=d.owner===null?'Land here to buy this deed.':d.owner===0?complete(0,cell.set)?'Set complete. Build up to three houses, then a hotel.':'Collect every letter in this word before you can build.':`To steal this deed, target it and play a rack word containing every letter of ${cell.set}.`;
    html=html.slice(0,-6)+`<p>${note}</p><div class="dialog-actions">${buttons}</div></div>`;
    await openDialog(html,()=>{
      if($('inspect-build'))$('inspect-build').onclick=()=>{build(g.players[0],cell);save();closeDialog();};
      if($('inspect-sell'))$('inspect-sell').onclick=()=>{
        g.players[0].cash+=resale;d.owner=null;d.level=0;
        log(`You sold ${cell.label} of ${cell.set} for ${money(resale)}.`,0);renderAll();save();closeDialog();
      };
      if($('inspect-steal'))$('inspect-steal').onclick=()=>{targetDeed=targetDeed===index?null:index;renderBoard();renderControls();closeDialog();$('word-input').focus();};
    });
  }
  async function inspectSet(name) {
    if(!canAct())return;
    const cells=BOARD.filter(c=>c.set===name);
    const html=cells.map(c=>{const d=g.deeds[c.index];return `<button class="duel-choice" data-inspect="${c.index}"><span class="set-mini ${d.owner!==null?'owned':''}" style="--set-color:${SETS[name].color};${d.owner!==null?'--owner:'+g.players[d.owner].color:''}">${c.label}</span><span>${c.label} of ${name}<small>${d.owner===null?'Available · land here to buy':g.players[d.owner].name+' owns this · '+money(rent(c))+' rent'}${d.level?' · '+(d.level===4?'hotel':d.level+' houses'):''}</small></span></button>`;}).join('');
    const result=await openDialog(dialogShell('LETTERS MAKE A WORD',name,`<p>${complete(0,name)?'Your set is complete. Choose a deed to build.':'Collect every letter in this word. Choose a deed to inspect it.'}</p><div class="duel-select">${html}</div>`),()=>{
      $('dialog-content').querySelectorAll('[data-inspect]').forEach(b=>b.onclick=()=>closeDialog(Number(b.dataset.inspect)));
    });
    if(Number.isInteger(result))inspectCell(result);
  }
  async function tradeLetter() {
    if(!canAct()||g.tradeUsed)return;
    let selected=0;
    const opts=Object.keys(VALUES).map(c=>`<option value="${c}">${c} · ${money(g.market[c].price)}</option>`).join('');
    await openDialog(dialogShell('A SMALL EXCHANGE. A NEW POSSIBILITY.','The letter market.',`<p>Replace one rack tile. Buy a specific letter at today’s price, or sell your tile for half its market price and draw a random replacement. One trade per turn.</p><div class="trade-grid">${g.hand.map((c,i)=>`<button class="trade-choice ${i===0?'selected':''}" data-trade-tile="${i}">${c}<small>SELL ${money(Math.floor((g.market[c]?.price||8)/2))}</small></button>`).join('')}</div><label class="trade-label" for="market-letter-choice">BUY A LETTER TO REPLACE YOUR SELECTION</label><select id="market-letter-choice" class="bid-input">${opts}</select>`,`<button class="button gold" id="market-buy">Buy selected letter</button><button class="button outline" id="market-sell">Sell & draw randomly</button><button class="button outline" data-close>Cancel</button>`),()=>{
      const select=$('market-letter-choice');select.value='E';
      const update=()=>{$('market-buy').textContent='Buy '+select.value+' · '+money(g.market[select.value].price);$('market-buy').disabled=g.players[0].cash<g.market[select.value].price;};
      select.onchange=update;update();
      $('dialog-content').querySelectorAll('[data-trade-tile]').forEach(b=>b.onclick=()=>{
        selected=Number(b.dataset.tradeTile);$('dialog-content').querySelectorAll('[data-trade-tile]').forEach(q=>q.classList.toggle('selected',q===b));
      });
      const finish=(letter,price,buy)=>{
        const old=g.hand[selected];g.players[0].cash+=buy?-price:price;g.hand[selected]=letter;g.tradeUsed=true;
        $('word-input').value='';log(`You ${buy?'bought '+letter+' for':'sold '+old+' for'} ${money(price)}${buy?'':', drawing '+(letter==='?'?'a blank':letter)}.`,0);
        dirtyRack='';renderAll();save();closeDialog();$('word-input').focus();
      };
      $('market-buy').onclick=()=>{const letter=select.value,price=g.market[letter].price;if(g.players[0].cash>=price)finish(letter,price,true);};
      $('market-sell').onclick=()=>finish(pick(BAG),Math.floor((g.market[g.hand[selected]]?.price||8)/2),false);
    });
  }

  function makeFate() {
    const type=Math.floor(random()*3);
    if(type===0) {
      const source=pick(WORDS.filter(w=>w.length>=4&&w.length<=6));
      let letters=shuffle(source.split(''));if(letters.join('')===source)letters=letters.reverse();
      const sorted=source.split('').sort().join('');
      return {title:'A word in disguise.',prompt:'Rearrange every letter into a common word.',letters,answer:source,validate:w=>DICTIONARY.has(w)&&w.split('').sort().join('')===sorted};
    }
    if(type===1) {
      const source=pick(SHORT_WORDS.filter(w=>w.length>=4)),first=source[0];
      return {title:'A good beginning.',prompt:`Make a word of at least 4 letters starting with ${first}. Use any letters.`,letters:[first,'…'],answer:source,validate:w=>DICTIONARY.has(w)&&w.length>=4&&w[0]===first};
    }
    const [source,list]=pick(RHYMES),answers=list.filter(w=>DICTIONARY.has(w));
    return {title:'A little rhyme time.',prompt:`Write a word that rhymes with ${source}. Use any letters.`,letters:source.split(''),answer:pick(answers),validate:w=>answers.includes(w)};
  }
  async function timedWord({title,prompt,letters,duration,validate,duel=false,eyebrow='FATE · A TEN-SECOND CHALLENGE'}) {
    let remaining=duration*1000,last=performance.now(),best='',finishing=false;
    const body=`<div class="challenge-head"><h2 id="dialog-title">${title}</h2><span id="challenge-clock" class="challenge-clock">${duration}</span></div><div class="challenge-prompt">${duel?'':'<img class="fate-card-icon" src="assets/fate-card-back.png" alt="Cream paper Fate card">'}${prompt}<span class="challenge-letters">${letters.join(' ')}</span></div><form id="challenge-form"><label class="sr-only" for="challenge-input">Your challenge word</label><input id="challenge-input" class="challenge-input" maxlength="8" spellcheck="false" autocomplete="off" placeholder="Your word…"><div id="challenge-feedback" class="challenge-feedback">${duel?'Your longest valid word counts. Ties keep both deeds.':'Use the dictionary. The clock starts now.'}</div><div class="dialog-actions"><button class="button gold" type="submit">${duel?'Bank this word':'Submit answer'} ↵</button><button class="button outline" id="challenge-finish" type="button">${duel?'Finish duel now':'Pass challenge'}</button></div></form>`;
    const result=await openDialog(`<div class="dialog-body"><div class="dialog-eyebrow">${eyebrow}</div>${body}</div>`,()=>{
      const finish=()=>{if(finishing)return;finishing=true;closeDialog({word:best,valid:!!best});};
      const input=$('challenge-input');input.focus({preventScroll:true});
      $('challenge-form').onsubmit=e=>{
        e.preventDefault();const word=input.value.toUpperCase().replace(/[^A-Z]/g,'');
        const feedback=$('challenge-feedback');
        if(!validate(word)) {feedback.textContent='That does not solve it. Try again while the clock is ticking.';feedback.className='challenge-feedback invalid';beep('bad');return;}
        if(word.length>best.length)best=word;
        feedback.textContent=duel?`${best} banked · ${best.length} letters. Try a longer word, or finish now.`:'That is the word. +$100!';feedback.className='challenge-feedback valid';beep('good');
        if(!duel)finish();else{input.value='';input.focus();}
      };
      $('challenge-finish').onclick=finish;
      const timer=setInterval(()=>{
        const now=performance.now();if(!paused&&!document.hidden)remaining-=now-last;last=now;
        const clock=$('challenge-clock');if(!clock)return;
        clock.textContent=Math.max(0,Math.ceil(remaining/1000));clock.classList.toggle('urgent',remaining<4000);
        if(remaining<=0)finish();
      },100);
      dialogCleanup=()=>clearInterval(timer);
    },false);
    return result||{word:'',valid:false};
  }
  async function fateCard(p,run) {
    const card=makeFate();log(`${p.name} drew a Fate Card: ${card.title}`,p.id);
    let result;
    if(p.id===0)result=await timedWord({...card,duration:10});
    else{if(!await delay(900,run))return;const success=random()<(p.id===2?.87:p.id===1?.73:.55);result={valid:success,word:success?card.answer:''};}
    if(run!==epoch)return;
    if(result.valid) {p.cash+=100;log(`${p.name} solved the Fate Card with ${result.word}. +$100.`,p.id);notify('Fate favours a good word.',`${p.name}: ${result.word} · +$100.`);}
    else {transfer(p,50,null,'Fate fine');log(`${p.name} missed the Fate Card. $50 to the jackpot. One answer: ${card.answer}.`,p.id);notify('A twist of fate.',`$50 to the jackpot. One possible answer was ${card.answer}.`,'bad');}
  }
  function aiDuelWord(p,hand) {
    const options=availableWords(hand).sort((a,b)=>b.length-a.length||score(b)-score(a));
    if(!options.length)return '';
    const ability=p.id===2?.9:p.id===1?.78:.62;
    return random()<ability?options[0]:pick(options.slice(0,Math.min(12,options.length)));
  }
  function settleDuel(challenger,opponent,stake,target,wordA,wordB) {
    g.stats.duels++;
    if(wordA.length>wordB.length) {
      g.deeds[target.index].owner=challenger.id;
      log(`${challenger.name} won the duel: ${wordA||'—'} (${wordA.length}) vs ${wordB||'—'} (${wordB.length}). ${target.label} of ${target.set} changes hands.`,challenger.id);
      notify('The longer word wins.',`${challenger.name} takes ${target.label} of ${target.set}: ${wordA} beats ${wordB||'no word'}.`);
    } else if(wordB.length>wordA.length) {
      g.deeds[stake.index].owner=opponent.id;
      log(`${opponent.name} won the duel: ${wordB||'—'} (${wordB.length}) vs ${wordA||'—'} (${wordA.length}). ${stake.label} of ${stake.set} changes hands.`,opponent.id);
      notify('The longer word wins.',`${opponent.name} takes ${stake.label} of ${stake.set}: ${wordB} beats ${wordA||'no word'}.`,challenger.id===0?'bad':'good');
    }else{log(`Duel tied: ${wordA||'no word'} vs ${wordB||'no word'}. Both deeds stay put.`);notify('Word for word. A draw.','The same length means both players keep their deeds.');}
    renderAll();
  }
  async function startDuel() {
    if(!canAct()||g.duelUsed||currentPlayer().jailed)return;
    const stakes=owned(0),targets=BOARD.filter(c=>c.kind==='property'&&g.deeds[c.index].owner!==null&&g.deeds[c.index].owner!==0);
    if(!stakes.length||!targets.length){notify('Bring a deed to the duel.','You and a rival must each own a property to stake.');return;}
    const options=items=>items.map(c=>`<option value="${c.index}">${c.label} of ${c.set}${g.deeds[c.index].owner!==0?' · '+g.players[g.deeds[c.index].owner].name:''}</option>`).join('');
    const chosen=await openDialog(dialogShell('TWO WORDS. ONE WINNING DEED.','Challenge the table.',`<p>Both players use your current rack. In 15 seconds, bank your longest valid word. The winner takes the other player’s staked deed, including buildings. Ties keep both. One duel per turn.</p><label class="trade-label" for="duel-stake">YOUR STAKE</label><select id="duel-stake" class="bid-input">${options(stakes)}</select><label class="trade-label" for="duel-target">THE DEED YOU WANT</label><select id="duel-target" class="bid-input">${options(targets)}</select>`,`<button class="button gold" id="duel-start">Start the 15s duel ⚑</button><button class="button outline" data-close>Keep my word</button>`),()=>{$('duel-start').onclick=()=>closeDialog({stake:Number($('duel-stake').value),target:Number($('duel-target').value)});});
    if(!chosen)return;
    const run=epoch,stake=BOARD[chosen.stake],target=BOARD[chosen.target],opponent=g.players[g.deeds[target.index].owner];
    g.duelUsed=true;g.phase='duel';renderControls();
    const opponentWord=aiDuelWord(opponent,g.hand);
    const result=await timedWord({title:`Your word against ${opponent.name}.`,prompt:'Use these seven tiles. Bank your longest word before the clock runs out.',letters:g.hand,duration:15,validate:w=>w.length>=3&&DICTIONARY.has(w)&&fits(w,g.hand),duel:true,eyebrow:`WORD DUEL · ${stake.label} / ${stake.set} ↔ ${target.label} / ${target.set}`});
    if(run!==epoch)return;
    settleDuel(g.players[0],opponent,stake,target,result.word,opponentWord);g.phase='word';renderAll();save();$('word-input').focus();
  }
  async function computerDuel(p,run) {
    const opponents=g.players.filter(q=>q.id!==p.id&&!q.bankrupt&&!q.jailed&&owned(q.id).length);
    if(!opponents.length)return;
    const opponent=pick(opponents),stake=pick(owned(p.id)),target=pick(owned(opponent.id));
    const wordA=aiDuelWord(p,g.hand);let wordB='';
    log(`${p.name} challenged ${opponent.name} to a word duel!`,p.id);
    if(opponent.id===0) {
      const result=await timedWord({title:`${p.name} has a word with you.`,prompt:`Your ${target.label} of ${target.set} is at stake. Use this rack to bank your longest word.`,letters:g.hand,duration:15,validate:w=>w.length>=3&&DICTIONARY.has(w)&&fits(w,g.hand),duel:true,eyebrow:'A RIVAL’S WORD DUEL · DEFEND YOUR DEED'});wordB=result.word;
    }else{wordB=aiDuelWord(opponent,g.hand);if(!await delay(600,run))return;}
    if(run!==epoch)return;settleDuel(p,opponent,stake,target,wordA,wordB);
  }
  async function rareAuction(run) {
    const letter=pick(['Q','Z','X','J']),price=g.market[letter].price;
    const budgets=g.players.map(p=>p.id===0?Math.max(0,p.cash):p.bankrupt?0:Math.max(0,Math.min(p.cash-60,Math.round(price*(p.id===2?3.4:p.id===3?4.2:2)+random()*40))));
    let high=10,bidder=null;
    const reply=()=>{
      const candidates=g.players.slice(1).filter(p=>!p.bankrupt&&p.id!==bidder&&budgets[p.id]>=high+10);
      if(candidates.length){const next=pick(candidates);high+=10;bidder=next.id;return true;}return false;
    };
    reply();
    await openDialog(dialogShell('RARE LETTER AUCTION · ROUND '+g.round,`A little ${letter}. A big opportunity.`,`<div class="auction-lot"><img src="assets/tile-${letter.toLowerCase()}.png" alt="${letter}"><div><h3>${letter} · ${VALUES[letter]} coins</h3><p>Guaranteed in the winner’s next rack.<br>Today’s market: ${money(price)}.</p></div></div><div id="auction-high" class="auction-bid"></div><p id="auction-status"></p><label class="trade-label" for="auction-bid-input">YOUR BID · MINIMUM $10 RAISE</label><input id="auction-bid-input" class="bid-input" type="number" step="10" min="20" value="20">`,`<button id="place-bid" class="button gold">Place bid ↗</button><button id="pass-auction" class="button outline">Pass & close bidding</button>`,false),()=>{
      const refresh=()=>{
        $('auction-high').textContent=money(high)+(bidder===null?' opening bid':' · '+g.players[bidder].name+' leads');
        $('auction-status').textContent=`Your cash: ${money(g.players[0].cash)}. Rivals can raise after your bid. Passing awards the letter to the current leader.`;
        $('auction-bid-input').min=high+10;$('auction-bid-input').value=high+10;$('place-bid').disabled=g.players[0].cash<high+10;
      };
      refresh();
      $('place-bid').onclick=()=>{
        const amount=Number($('auction-bid-input').value);
        if(!Number.isInteger(amount)||amount<high+10||amount>g.players[0].cash){$('auction-status').textContent='Bid at least $10 above the leader, within your cash balance.';return;}
        high=amount;bidder=0;
        if(!reply()){closeDialog();return;}refresh();beep('good');
      };
      $('pass-auction').onclick=()=>closeDialog();
    },false);
    if(run!==epoch)return;
    if(bidder!==null){g.players[bidder].cash-=high;g.reserved[bidder].push(letter);g.stats.auctions++;g.auctionHistory.unshift({round:g.round,letter,price:high,winner:bidder});log(`${g.players[bidder].name} won ${letter} at auction for ${money(high)}. It arrives in their next rack.`,bidder);notify('Sold. To the wordsmith.',`${g.players[bidder].name} bought ${letter} for ${money(high)}.`);}
    else log(`No bids for ${letter}. The auction closed.`);
    renderAll();save();
  }
  async function auctionInfo() {
    if(!canAct())return;
    const last=g.auctionHistory[0],next=Math.ceil(g.round/5)*5;
    await choice('Rare letters. Real opportunities.',`A Q, Z, X or J is auctioned after every fifth round, before the next rack. Highest bid wins. ${next>=30?'The final round closes the city instead of opening a new auction.':'Next auction: after round '+next+'.'}${last?' Last sale: '+last.letter+' to '+g.players[last.winner].name+' for '+money(last.price)+'.':''}`,[{label:'Back to my word',value:'close',gold:true}],'THE RARE LETTER ROOM',true);
  }

  async function pauseGame() {
    if(!g||g.phase==='over'||$('game-dialog').open)return;
    setPaused(true);
    const response=await choice('Your table can wait.','Take a breath. Your current turn stays right here.',[{label:'Back to the game',value:'resume',gold:true},{label:'How to play',value:'rules'},{label:'Main menu',value:'menu'}],'A LITTLE PAUSE');
    if(response==='rules'){rulesReturn='game';showScreen('rules');}
    else if(response==='menu'){showScreen('menu');$('resume-button').hidden=false;$('resume-button').textContent='Return to your table →';}
    else setPaused(false);
  }
  function openRules(from) {
    if(from==='game'&&(!g||g.phase==='between'||g.phase==='over'))return;
    rulesReturn=from;if(from==='game')setPaused(true);showScreen('rules');
  }
  function closeRules() {showScreen(rulesReturn);if(rulesReturn==='game'){setPaused(false);renderAll();}}
  async function requestFreshGame() {
    if(g&&g.phase!=='over'||loadSaved()) {
      const answer=await choice('A fresh page for the city.','Starting again replaces the saved table. Ready for seven new letters?',[{label:'Start a new game',value:'new',gold:true},{label:'Keep my table',value:'keep'}],'A NEW BEGINNING',true);
      if(answer!=='new')return;
    }
    newGame();
  }
  function resumeTable() {
    if(g&&g.phase!=='over'){showScreen('game');setPaused(false);renderAll();if(g.phase==='between')showRoundSummary();}
    else resumeGame();
  }
  function addRackLetter(index) {
    if(!canAct())return;
    const letter=g.hand[index],input=$('word-input');
    const pool=g.hand.map((c,i)=>({c,i})),used=new Map();
    [...input.value.toUpperCase()].forEach((c,position)=>{let i=pool.findIndex(t=>t.c===c);if(i<0)i=pool.findIndex(t=>t.c==='?');if(i>=0)used.set(pool.splice(i,1)[0].i,position);});
    if(used.has(index)){const at=used.get(index);input.value=input.value.slice(0,at)+input.value.slice(at+1);updateWordFeedback();input.focus();return;}
    if(letter==='?') {
      openDialog(dialogShell('A BLANK. EVERY POSSIBILITY.','Choose your letter.',`<p>The blank can be any letter and is worth zero coins.</p><div class="blank-grid">${Object.keys(VALUES).map(c=>`<button class="trade-choice" data-blank="${c}">${c}</button>`).join('')}</div>`),()=>{
        $('dialog-content').querySelectorAll('[data-blank]').forEach(b=>b.onclick=()=>{input.value+=b.dataset.blank;closeDialog();updateWordFeedback();input.focus();});
      });return;
    }
    input.value+=letter;updateWordFeedback();input.focus();
  }
  function bindEvents() {
    $('play-button').onclick=requestFreshGame;$('rules-play').onclick=()=>{if(rulesReturn==='game')closeRules();else requestFreshGame();};
    $('how-button').onclick=()=>openRules('menu');$('rules-back').onclick=closeRules;
    $('resume-button').onclick=resumeTable;$('home-button').onclick=pauseGame;$('pause-button').onclick=pauseGame;
    $('game-help').onclick=()=>{if(!$('game-dialog').open)openRules('game');};
    $('word-form').onsubmit=e=>{e.preventDefault();submitWord();};
    $('word-input').oninput=()=>{const input=$('word-input');input.value=input.value.toUpperCase().replace(/[^A-Z]/g,'').slice(0,7);updateWordFeedback();};
    $('clear-word').onclick=()=>{if(!canAct())return;$('word-input').value='';updateWordFeedback();$('word-input').focus();};
    $('letter-rack').onclick=e=>{const b=e.target.closest('[data-letter]');if(b)addRackLetter(Number(b.dataset.letter));};
    $('shuffle-button').onclick=()=>{if(!canAct())return;g.hand=shuffle(g.hand);dirtyRack='';renderRack();save();beep('good');};
    $('pass-button').onclick=passTurn;$('bail-button').onclick=payBail;$('trade-button').onclick=tradeLetter;
    $('duel-button').onclick=startDuel;$('auction-button').onclick=auctionInfo;
    $('board-tiles').onclick=e=>{const b=e.target.closest('[data-cell]');if(b)inspectCell(Number(b.dataset.cell));};
    $('set-list').onclick=e=>{const b=e.target.closest('[data-set]');if(b)inspectSet(b.dataset.set);};
    $('next-round').onclick=nextRound;$('play-again').onclick=newGame;
    $('over-menu').onclick=()=>{$('over-screen').hidden=true;showScreen('menu');};
    $('speed-button').onclick=()=>{speed=speed===1?2:speed===2?3:1;$('speed-button').textContent=speed+'×';$('speed-button').setAttribute('aria-label','Rival speed: '+speed+' times');};
    document.querySelectorAll('.sound-toggle').forEach(b=>b.onclick=()=>{
      soundEnabled=!soundEnabled;
      document.querySelectorAll('.sound-toggle').forEach(q=>{q.innerHTML='♪'+(activeScreen==='menu'?'<span>'+(soundEnabled?'ON':'OFF')+'</span>':'');q.setAttribute('aria-label','Turn sound '+(soundEnabled?'off':'on'));q.title='Sound '+(soundEnabled?'on':'off');});beep('good');
    });
    $('game-dialog').addEventListener('cancel',e=>{e.preventDefault();if($('game-dialog').dataset.closable==='yes')closeDialog();});
    $('dialog-content').addEventListener('click',e=>{if(e.target.closest('[data-close]'))closeDialog();});
    document.addEventListener('keydown',e=>{
      if($('game-dialog').open)return;
      if(activeScreen==='game'&&g&&['between','over'].includes(g.phase))return;
      if(e.key==='Escape'&&activeScreen==='game'){e.preventDefault();pauseGame();return;}
      if(e.key==='?'&&activeScreen==='game'){e.preventDefault();openRules('game');return;}
      if(e.target.matches('input,select,textarea'))return;
      if(canAct()&&/^[a-zA-Z]$/.test(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();$('word-input').value=($('word-input').value+e.key.toUpperCase()).slice(0,7);$('word-input').focus();updateWordFeedback();}
      else if(canAct()&&e.key==='Enter'){e.preventDefault();submitWord();}
    });
    window.addEventListener('resize',resizeBoard);
    if('ResizeObserver' in window)new ResizeObserver(resizeBoard).observe($('board-space'));
  }
  function boot() {
    bindEvents();
    $('dictionary-count').textContent=WORDS.length.toLocaleString('en-US')+' COMMON WORDS · 3–8 LETTERS';
    $('resume-button').hidden=!loadSaved();
    // These links choose real screens; no staged game state or screenshot renderer is involved.
    const view=new URLSearchParams(location.search).get('view');
    if(view==='rules')openRules('menu');
    else if(view==='play')newGame();
    else showScreen('menu');
  }
  boot();
})();
