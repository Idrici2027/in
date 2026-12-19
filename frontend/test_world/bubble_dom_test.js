// Browser-level acceptance test for the actual world HTML, CSS, WebGL render loop and bubble DOM.
// Run: node frontend/test_world/bubble_dom_test.js (requires Chromium with SwiftShader support).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const worldDir = path.join(__dirname, '..', 'assets', 'world');
const sourceHtml = fs.readFileSync(path.join(worldDir, 'world.html'), 'utf8');
const seed = JSON.parse(fs.readFileSync(path.join(worldDir, 'robots_seed.json'), 'utf8'));
const seedJson = JSON.stringify(seed).replace(/</g, '\\u003c');
const tempHtml = path.join(worldDir, '._bubble_dom_test_' + process.pid + '.html');
const instrument = '<script>window.__testRaf=null;window.requestAnimationFrame=function(f){window.__testRaf=f;return 1;};var __create=window.WorldRender.create;window.WorldRender.create=function(env){window.__testApp=__create(env);return window.__testApp;};</script>';
const probe = `<script>
(function(){
  var checks=[], errors=[], testNow=performance.now()+120;
  function check(name, pass, detail){checks.push({name:name,pass:!!pass,detail:detail||''});}
  function finish(){var p=document.createElement('pre');p.id='bubble-acceptance-result';p.textContent=JSON.stringify({checks:checks,errors:errors});document.body.appendChild(p);try{window.__testApp.setActive(false);}catch(e){}}
  function tick(n){for(var i=0;i<n;i++){var f=window.__testRaf;window.__testRaf=null;testNow+=60;if(f)f(testNow);}}
  function rect(el){var r=el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};}
  function findBubble(id){return Array.prototype.slice.call(document.querySelectorAll('#overlay .bubble')).filter(function(e){return e.textContent.indexOf('Acceptance '+id+' ')===0;})[0]||null;}
  function visible(el){var s=getComputedStyle(el);return s.display!=='none'&&s.visibility!=='hidden'&&parseFloat(s.opacity)>0;}
  function within(el,box){var r=rect(el);return r.left>=box.left-0.5&&r.top>=box.top-0.5&&r.right<=box.right+0.5&&r.bottom<=box.bottom+0.5;}
  function disjoint(a,b){var x=rect(a),y=rect(b);return x.right<=y.left+0.5||y.right<=x.left+0.5||x.bottom<=y.top+0.5||y.bottom<=x.top+0.5;}
  function tailError(el,robot,state,canvas){var p=WorldRender.math.project(state.cam.matrix(canvas.width/canvas.height),robot.x,2*(robot.id==='nemo'?1.18:1),robot.z,canvas.clientWidth,canvas.clientHeight);var tail=parseFloat(el.style.getPropertyValue('--tail-x'));return p&&isFinite(tail)?Math.abs((rect(el).left-document.getElementById('overlay').getBoundingClientRect().left+tail)-p.x):Infinity;}
  window.addEventListener('error',function(e){errors.push(String(e.message||e.error||'JavaScript error'));});
  try{
    if(window.__worldWatchdog)clearInterval(window.__worldWatchdog);
    var canvas=document.getElementById('gl'),overlay=document.getElementById('overlay');
    [canvas,overlay].forEach(function(e){e.style.width='360px';e.style.height='600px';e.style.left='0';e.style.right='auto';});
    window.world.load(JSON.stringify({records:__SEED__,clockMinutes:540}));
    var app=window.__testApp,state=app._state(),world=state.world;
    tick(1);
    var candidates=world.robots.map(function(r){var p=WorldRender.math.project(state.cam.matrix(canvas.width/canvas.height),r.x,2*(r.id==='nemo'?1.18:1),r.z,canvas.clientWidth,canvas.clientHeight);return {robot:r,point:p};}).filter(function(x){return x.point&&x.point.x>=5&&x.point.x<=canvas.clientWidth-5&&x.point.y>=5&&x.point.y<=canvas.clientHeight-5;}).sort(function(a,b){return a.point.x-b.point.x;});
    check('test viewport has at least two projected agents',candidates.length>=2,'count='+candidates.length);
    if(candidates.length<2){finish();return;}
    world.robots.forEach(function(r){r.bubble=null;r.inter=null;});
    var pair=[candidates[0].robot,candidates[1].robot], originalUpdate=world.update;
    world.update=function(){};
    pair.forEach(function(r,i){world._say(r,'Acceptance '+r.id+' initial message '+(i+1),'rules',10);});
    tick(3);
    var first=findBubble(pair[0].id),second=findBubble(pair[1].id),overlayBox=rect(overlay);
    check('two speech bubbles are inserted into the real overlay DOM',!!first&&!!second,'found='+(first&&second?2:(first||second?1:0)));
    check('both messages are rendered as visible DOM text',!!first&&!!second&&first.textContent.indexOf('initial message')>=0&&second.textContent.indexOf('initial message')>=0&&visible(first)&&visible(second));
    check('both complete bubble boxes remain within the clipped world viewport',!!first&&!!second&&within(first,overlayBox)&&within(second,overlayBox));
    check('simultaneous agent bubbles do not overlap',!!first&&!!second&&disjoint(first,second));
    var clock=document.getElementById('clock'),score=document.getElementById('score'),savedTransform=first.style.transform,clockBox=rect(clock);
    var overlapLeft=clockBox.left+2,overlapTop=clockBox.top+2;
    first.style.transform='translate3d('+(overlapLeft-overlayBox.left+first.offsetWidth/2)+'px,'+(overlapTop-overlayBox.top+first.offsetHeight)+'px,0) translate(-50%,-100%)';
    var overlapBubble=rect(first),bubbleZ=parseInt(getComputedStyle(first).zIndex,10),clockZ=parseInt(getComputedStyle(clock).zIndex,10)||0,scoreZ=parseInt(getComputedStyle(score).zIndex,10)||0;
    var intersectsClock=overlapBubble.left<clockBox.right&&overlapBubble.right>clockBox.left&&overlapBubble.top<clockBox.bottom&&overlapBubble.bottom>clockBox.top;
    check('speech bubble stacking is above overlapping HUD controls and score',intersectsClock&&bubbleZ>clockZ&&bubbleZ>scoreZ,'bubble z='+bubbleZ+', clock z='+clockZ+', score z='+scoreZ);
    first.style.transform=savedTransform;
    var retained=first;
    world._say(pair[0],'Acceptance '+pair[0].id+' updated server reply','ai',10);
    tick(1); first=findBubble(pair[0].id);
    check('new reply sequence updates the existing bubble text',first===retained&&first.textContent.indexOf('updated server reply')>=0);
    var beforeMove=first&&first.style.transform,beforeTail=first?parseFloat(first.style.getPropertyValue('--tail-x')):NaN;
    var beforePoint=WorldRender.math.project(state.cam.matrix(canvas.width/canvas.height),pair[0].x,2*(pair[0].id==='nemo'?1.18:1),pair[0].z,canvas.clientWidth,canvas.clientHeight);
    pair[0].x+=8; tick(1); first=findBubble(pair[0].id);
    var afterPoint=WorldRender.math.project(state.cam.matrix(canvas.width/canvas.height),pair[0].x,2*(pair[0].id==='nemo'?1.18:1),pair[0].z,canvas.clientWidth,canvas.clientHeight);
    var tailMoved=first&&Math.abs(parseFloat(first.style.getPropertyValue('--tail-x'))-beforeTail)>1;
    check('bubble follows its agent movement and tail remains aimed at its head',!!first&&Math.abs(afterPoint.x-beforePoint.x)>5&&(first.style.transform!==beforeMove||tailMoved)&&tailError(first,pair[0],state,canvas)<5,'tail error px='+(first?tailError(first,pair[0],state,canvas):'missing'));
    var camera=state.cam, beforeCamera=first&&first.style.transform;
    camera.mode='free';camera.gyaw+=0.06;camera.gdist*=0.97;camera.gpitch+=0.02;
    tick(3); first=findBubble(pair[0].id); second=findBubble(pair[1].id);
    check('bubbles stay visible and track their agents after camera pan/zoom',!!first&&!!second&&visible(first)&&visible(second)&&first.style.transform!==beforeCamera&&tailError(first,pair[0],state,canvas)<7);
    camera.mode='overview';camera.tx=camera.gx=0;camera.ty=camera.gy=0;camera.tz=camera.gz=12;camera.yaw=camera.gyaw=0;camera.pitch=camera.gpitch=0.95;camera.dist=camera.gdist=88;
    [canvas,overlay].forEach(function(e){e.style.width='320px';e.style.height='520px';});
    tick(2); first=findBubble(pair[0].id); second=findBubble(pair[1].id); overlayBox=rect(overlay);
    check('bubbles stay visible and clipped correctly after viewport resize',!!first&&!!second&&visible(first)&&visible(second)&&within(first,overlayBox)&&within(second,overlayBox),'viewport='+canvas.clientWidth+'x'+canvas.clientHeight);
    var savedX=pair[0].x,savedZ=pair[0].z,hiddenPoint=null;
    var eye=camera.eye(),dx=eye[0]-camera.tx,dz=eye[2]-camera.tz;
    for(var k=1.2;k<8&&!hiddenPoint;k+=0.4){var bx=camera.tx+dx*k,bz=camera.tz+dz*k;if(!WorldRender.math.project(camera.matrix(canvas.width/canvas.height),bx,2,pair[0].z,canvas.clientWidth,canvas.clientHeight))hiddenPoint={x:bx,z:pair[0].z};if(!hiddenPoint&&!WorldRender.math.project(camera.matrix(canvas.width/canvas.height),pair[0].x,2,camera.tz+dz*k,canvas.clientWidth,canvas.clientHeight))hiddenPoint={x:pair[0].x,z:camera.tz+dz*k};}
    if(hiddenPoint){pair[0].x=hiddenPoint.x;pair[0].z=hiddenPoint.z;tick(1);var hidden=findBubble(pair[0].id);var hiddenKept=!!hidden&&hidden.textContent.indexOf('updated server reply')>=0&&hidden.style.display==='none';pair[0].x=savedX;pair[0].z=savedZ;tick(1);first=findBubble(pair[0].id);check('temporary failed projection hides only the frame, then restores the same message',hiddenKept&&first===retained&&visible(first)&&first.textContent.indexOf('updated server reply')>=0);}else check('temporary failed projection test point found',false,'camera produced no point behind its near plane');
    world.robots.forEach(function(r){r.inter=null;r.summoned=null;});
    pair[0].bubble.ttl=0.01;world.update=function(dt){originalUpdate.call(world,Math.min(dt,0.05));};tick(1);world.update=function(){};first=findBubble(pair[0].id);
    check('bubble is removed from display after engine TTL expires',!pair[0].bubble&&!!first&&first.style.display==='none');
    app.follow('nemo');tick(8);app.nemoCall();tick(2);
    var thinkingDom=Array.prototype.slice.call(document.querySelectorAll('#overlay .bubble.thinking')).filter(function(e){return e.textContent==='…';})[0]||null;
    check('real nemoCall creates a visible thinking bubble in the world DOM',!!thinkingDom&&visible(thinkingDom),'found='+(!!thinkingDom));
    app.nemoReply('Acceptance Nemo live chat reply');tick(2);
    var replyDom=Array.prototype.slice.call(document.querySelectorAll('#overlay .bubble.ai')).filter(function(e){return e.textContent.indexOf('Acceptance Nemo live chat reply')>=0;})[0]||null;
    check('real nemoReply replaces the thinking state with visible reply text in the DOM',!!replyDom&&visible(replyDom),'found='+(!!replyDom));
  }catch(e){check('browser acceptance script completed without exception',false,String(e&&e.stack||e));}
  finish();
})();
</script>`.replace('__SEED__', seedJson);

const html = sourceHtml
  .replace('<script src="world_agents_ui.js"></script>', '<script src="world_agents_ui.js"></script>' + instrument)
  .replace('</body>', probe + '</body>');

function findChromium() {
  if (process.env.CHROMIUM_BIN) return process.env.CHROMIUM_BIN;
  return 'chromium';
}

try {
  fs.writeFileSync(tempHtml, html);
  const output = execFileSync(findChromium(), [
    '--headless', '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--allow-file-access-from-files', '--virtual-time-budget=2500',
    '--window-size=500,700', '--dump-dom', tempHtml
  ], { encoding: 'utf8', timeout: 60000, maxBuffer: 12 * 1024 * 1024 });
  const match = output.match(/<pre id="bubble-acceptance-result">([\s\S]*?)<\/pre>/);
  if (!match) throw new Error('Chromium did not return the DOM acceptance result.');
  const result = JSON.parse(match[1]);
  result.checks.forEach(c => console.log(`${c.pass ? 'ok' : 'FAIL'} - ${c.name}${c.detail ? ` (${c.detail})` : ''}`));
  result.errors.forEach(e => console.error('JavaScript error:', e));
  const passed = result.checks.filter(c => c.pass).length;
  const failed = result.checks.length - passed + result.errors.length;
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
} catch (error) {
  console.error('Bubble DOM acceptance test failed:', error.message);
  process.exitCode = 1;
} finally {
  try { fs.unlinkSync(tempHtml); } catch (_) {}
}
