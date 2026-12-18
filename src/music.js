// "Dawn of the Doors" — the hub now plays the DOORS (Roblox) OST theme.
// The attached MIDI was converted to a compact note list (embedded below)
// and is synthesised with Web Audio only: an additive piano voice (decaying
// sine partials + a felt-hammer noise tick) through the same lookahead
// scheduler and autoplay-resume machinery as before. ~3:37, loops seamlessly.
export function createHubMusic() {
  let ctx = null, master = null, timer = null, resumeTimer = null, running = false, noiseBuf = null;
  let i = 0, base = 0;
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // Note data: ";"-separated records of "dt,dur,note,vel" in base-36
  // milliseconds — dt is the gap from the previous note's start.
  const DATA =
    "0,m,10,1h;b,m,1b,13;x,m,1b,11;0,4u,1u,d;m,m,10,1i;b,1i,1b,13;1t,m,1b,y;x,m,1b,10;1t,m,1b,y;x,1t,1b,y;17,x,1i,b" +
    ";x,m,1b,t;x,1i,1b,u;b,31,1r,a;8r,x,z,1f;17,2q,1r,a;m,m,y,1e;m,48,z,1f;4j,g0,z,1e;4u,1i,1r,d;bh,x,1r,c;m,2q,z,1" +
    "b;31,11g,z,19;79,4j,1r,k;6n,1i,1n,c;m,x,2h,a;0,79,1y,f;2q,dl,2h,i;31,2q,1r,a;fp,1i,1i,a;24,dl,2d,l;b,m,19,1k;m" +
    ",m,1a,1j;m,m,19,1j;1i,m,19,1g;1i,m,19,1d;1i,m,1a,1e;6n,m,13,1c;x,48,1u,g;1t,m,12,1b;0,m,1f,12;x,x,1e,13;m,m,12" +
    ",1a;1i,m,12,1c;m,m,1d,12;0,7v,1q,d;b,17,12,1d;m,17,1u,9;x,17,12,1c;1i,17,12,1d;m,m,1d,y;b,3m,1u,a;b,17,1e,z;b," +
    "17,12,1c;17,m,1e,w;b,17,12,1c;b,85,2d,h;x,m,1e,10;b,m,12,1d;x,17,12,1d;1i,17,12,1c;1i,17,12,1d;0,48,1q,a;17,17" +
    ",1e,z;b,17,12,1e;1i,17,12,1e;1i,17,12,1d;17,x,1e,w;b,24,12,1d;17,m,1d,10;17,17,12,1f;1i,2q,12,1e;x,x,1f,u;24,1" +
    "7,12,1e;1i,m,12,1e;b,x,1f,m;m,79,12,1e;79,1i,1u,b;b,146,12,1e;31,m,1d,t;dw,8r,2l,b;9d,3c,1q,9;4j,x,1d,i;24,x,1" +
    "i,9;7k,17,2e,9;b,m,11,16;x,x,1a,1f;b,x,1u,f;1i,m,15,1b;m,m,10,16;x,m,1a,1c;17,x,1a,1e;m,24,1u,k;17,m,15,1d;17," +
    "x,1u,i;1i,m,19,1c;2f,x,1u,i;17,m,10,18;0,x,1u,c;x,m,19,18;1t,m,15,1g;m,1t,1u,d;6y,m,10,19;2q,m,15,1a;17,m,15,1" +
    "d;m,m,10,19;17,m,10,19;b,4u,1n,e;17,m,15,1d;17,m,15,1b;1t,m,10,1a;3x,m,15,1a;4j,m,15,19;17,m,15,1a;m,m,10,19;1" +
    "7,24,1n,c;1i,m,15,19;17,m,15,19;x,3c,1q,d;x,m,10,17;1t,1i,1i,a;24,m,15,17;x,x,1i,d;24,1t,1j,e;61,m,16,19;48,m," +
    "17,14;1i,m,15,17;17,m,15,15;b,x,1j,b;0,24,1x,g;0,31,2l,e;0,3c,2g,c;17,m,14,17;0,4j,1n,c;31,m,15,13;17,x,15,16;" +
    "b,17,2g,9;48,m,16,16;17,m,15,15;x,x,1j,i;3m,m,16,12;17,m,15,13;2f,17,1n,a;24,m,16,10;24,2f,1s,h;0,55,2g,i;1i,m" +
    ",1a,1h;m,m,19,1f;x,m,x,18;m,m,1a,1e;b,m,x,19;m,m,1a,1e;1i,m,x,19;m,m,1a,1c;b,m,x,19;17,m,x,18;0,m,19,19;x,m,x," +
    "1a;m,m,1a,17;x,48,1s,f;m,48,2g,a;x,m,x,1a;x,m,x,1b;m,m,y,1a;m,m,x,1a;x,x,x,19;x,m,19,10;24,m,x,1a;b,3c,1s,d;x," +
    "m,x,19;b,m,1a,t;m,m,x,19;x,m,x,1a;x,x,x,1a;17,m,x,19;x,m,x,19;m,m,y,1a;x,m,y,19;m,m,x,19;0,3m,1s,f;x,m,x,18;m," +
    "m,y,19;m,m,x,17;x,m,x,18;x,m,x,19;m,m,y,19;m,m,x,17;x,m,x,18;x,x,x,19;1i,m,y,18;m,m,x,18;x,m,x,18;m,m,y,18;m,m" +
    ",x,17;0,3c,1j,i;x,m,x,18;x,m,x,17;m,m,y,17;m,m,x,18;x,m,x,17;x,x,x,17;17,1t,x,16;m,3x,1d,h;24,x,x,17;17,m,x,16" +
    ";x,x,x,16;17,m,x,16;x,1i,x,15;1i,m,y,15;m,m,x,15;x,x,x,16;17,m,x,14;x,1i,x,16;1t,x,x,15;17,x,x,15;17,1i,x,14;1" +
    "t,m,x,14;0,2f,1g,e;x,x,x,14;17,x,x,13;17,1t,x,13;24,24,x,13;24,m,y,13;m,1i,x,13;17,1i,1j,j;m,1t,x,12;1t,m,y,12" +
    ";b,17,1j,c;b,m,x,11;x,m,x,12;x,m,x,12;x,m,x,11;x,24,x,11;2f,m,x,11;x,1t,x,11;24,m,x,z;x,1t,x,11;24,m,x,z;x,1i," +
    "x,z;1t,x,x,z;17,m,x,y;x,x,x,y;0,31,1g,a;17,m,x,z;x,m,x,y;1i,h8,1u,k;2q,24,2d,c;b,m,1b,18;m,m,10,1j;b,m,1b,18;m" +
    ",m,10,1i;x,m,10,1j;x,m,10,1i;b,m,1b,15;m,m,10,1i;b,m,1b,14;m,m,10,1i;b,m,1b,15;m,m,10,1i;b,m,1b,14;x,m,1b,11;x" +
    ",1i,1b,13;1t,m,1b,10;x,m,1b,z;x,m,1b,y;x,m,1b,x;x,m,1b,v;x,m,1b,v;x,m,1b,u;x,m,1b,v;24,1i,1b,v;3c,4j,1r,9;31,m" +
    ",z,1d;1t,m,y,1d;17,m,z,1e;x,3m,z,1f;3x,c3,z,1f;6n,7k,1u,h;5r,dl,z,1c;1i,6n,1r,9;3x,2q,1u,a;3x,x,1n,d;48,1i,1r," +
    "a;b,ut,z,18;8r,1i,1z,c;0,2q,2b,k;0,5g,1r,c;4u,x,1m,d;24,17,1n,c;6y,31,2b,f;6y,1i,2b,9;1i,x,z,10;1i,av,2d,q;b,m" +
    ",19,1j;m,m,1a,1j;m,m,19,1j;b,2q,26,b;17,m,19,1g;1i,m,19,1c;0,2f,1u,b;85,m,13,1c;x,m,1e,15;b,m,12,1a;17,m,1e,14" +
    ";1i,m,1e,12;b,m,12,19;17,m,1e,12;b,m,12,1b;x,17,12,1c;17,x,1e,10;b,17,12,1d;17,x,1e,z;b,17,12,1c;0,3x,2d,h;17," +
    "m,1e,x;b,m,12,1d;x,2q,1u,c;b,m,1e,z;b,17,12,1c;17,m,1e,z;b,m,12,1c;17,m,1e,z;b,m,12,1c;x,2q,12,1d;2q,17,1e,y;b" +
    ",17,12,1d;1i,17,12,1d;0,2f,1u,e;1i,17,12,1d;17,17,1e,x;b,m,12,1e;x,17,12,1d;1i,5r,12,1f;61,24,12,1e;1i,x,1f,k;" +
    "x,l5,12,1e;1i,92,1q,h;ce,ak,1q,d;7k,pd,12,1c;1i,24,2l,e;9d,2q,1q,d;da,1i,1q,e;3m,m,1a,19;m,m,15,1c;m,m,10,1c;1" +
    "7,m,10,1c;3x,m,14,1b;m,m,10,1b;2q,24,1n,9;1t,m,10,1c;4j,m,10,1c;4j,m,10,1c;m,m,14,19;m,m,10,1c;24,1i,1n,9;17,m" +
    ",10,1b;m,m,14,18;m,m,10,1b;4j,m,10,1b;17,17,1q,a;3c,m,10,19;0,17,1i,d;m,m,14,17;3x,m,10,1a;17,m,10,1a;17,m,10," +
    "1a;3c,m,10,1a;1t,m,12,17;79,m,10,18;17,m,10,18;1t,m,12,15;4j,x,1i,b;3x,m,10,16;1i,o6,26,u;m,17,2p,a;2f,m,10,15" +
    ";17,48,1q,d;m,m,14,10;aa,m,u,y;6y,m,13,z;1t,3c,29,p;17,m,19,1g;x,m,19,1f;x,m,x,18;m,m,1a,1e;m,m,w,19;x,m,19,1d" +
    ";x,m,x,19;m,m,1a,1a;m,m,w,19;b,m,1a,1b;m,m,19,19;x,m,x,19;m,m,1a,16;x,m,1a,17;b,x,x,1b;b,3c,29,a;x,m,x,1a;m,m," +
    "1a,z;b,m,x,1a;17,m,x,19;x,x,x,1a;17,m,x,18;x,m,x,19;17,m,w,18;17,m,y,1a;m,m,x,19;x,m,x,1a;b,m,1a,10;m,m,x,1b;m" +
    ",m,y,1a;m,1i,x,19;2f,m,y,19;m,m,x,18;x,m,x,19;x,x,x,19;17,m,x,18;x,m,x,19;x,x,x,19;17,m,x,19;x,m,x,19;x,x,x,19" +
    ";17,1t,x,18;24,1i,x,18;1t,m,x,18;m,m,y,18;m,m,x,17;x,m,x,18;x,x,x,17;17,m,x,16;x,m,x,17;x,x,x,17;17,m,x,16;x,m" +
    ",x,15;x,x,x,17;17,m,x,16;x,m,x,15;m,m,y,15;m,m,x,14;x,m,x,15;b,31,1s,a;m,1i,x,15;1t,3x,x,16;m,3x,1j,k;3m,x,x,1" +
    "4;17,m,x,13;x,m,x,15;x,24,x,14;2f,1t,x,13;24,17,x,13;1i,m,x,13;x,x,x,12;17,m,x,13;0,17,1g,g;b,24,2b,c;b,9z,2n," +
    "j;b,x,x,12;17,m,x,12;m,x,1k,g;b,x,x,12;0,24,1g,g;1i,m,y,10;m,m,x,12;x,m,x,13;m,m,y,11;m,1i,x,12;m,2f,2b,e;x,m," +
    "y,10;m,1i,x,10;1t,m,x,11;x,1t,x,z;24,x,x,10;17,m,x,10;x,m,x,10;m,m,y,y;17,x,x,z;17,1i,x,10;1t,x,x,x;17,m,x,y;1" +
    "7,u7,26,p;b,3x,2p,b;b,24,1r,g;b,m,12,19;3x,m,10,1k;1t,m,10,1i;x,m,10,1h;x,m,10,1g;x,m,10,1g;0,5g,1r,h;x,m,10,1" +
    "e;17,m,1b,x;m,m,10,1b;b,m,1b,w;m,m,10,1b;m,x,1b,10;17,m,1b,x;1i,x,1i,b;0,24,1b,11;0,3m,1r,i;2f,2f,1b,x;3c,x,1m" +
    ",9;m,m,y,1a;0,m,1c,t;x,m,y,1b;0,m,1b,x;m,2f,1n,j;b,m,y,1e;x,m,y,1f;0,m,1b,t;x,m,y,1f;0,x,1i,c;m,o6,1r,p;b,m,z," +
    "1f;x,m,y,1d;0,79,1u,k;b,5g,1m,i;m,m,y,1e;x,m,y,1e;1t,m,y,1d;m,aa,z,1f;4j,6c,1u,f;17,1i,1n,o;24,17,1f,9;24,3m,1" +
    "m,m;m,gb,z,1d;7k,24,1m,k;2f,1t,1m,m;0,7k,1r,d;2f,24,1n,h;48,m,z,15;b,1t,1i,c;m,m,z,10;m,m,y,10;m,x,1m,b;0,17,z" +
    ",11;x,3x,1i,a;m,m,z,z;m,m,y,y;17,m,z,x;1i,x,z,y;0,61,1r,o;x,1i,1m,j;b,1i,z,10;1t,1t,z,z;b,x,1m,d;1i,x,2a,e;b,b" +
    "6,2m,h;0,kj,z,17;1i,9o,1r,q;x,m,1e,t;b,4j,1m,r;2q,1i,1f,u;3c,m,1g,t;x,17,1n,g;0,48,2a,b;1t,1i,1n,j;17,9o,1r,i;" +
    "3m,x,1n,b;24,17,1n,a;2f,24,z,10;24,m,y,16;b,3x,2d,h;0,55,26,b;b,fe,2p,n;b,x,19,1e;17,x,19,1i;x,m,1a,1e;b,3m,1u" +
    ",f;b,m,19,1d;x,m,1a,1f;1i,x,1m,d;2f,17,1m,m;m,48,1q,f;31,m,12,1j;17,x,12,1j;x,24,1u,b;b,17,12,1j;x,x,1m,d;m,17" +
    ",12,1k;1i,2q,12,1i;0,55,2p,f;1i,m,1d,10;1i,m,12,1f;0,x,1q,9;1i,m,12,1d;17,x,1e,u;0,3m,1u,h;b,m,12,19;x,17,12,1" +
    "f;1i,17,12,1e;1i,17,12,1g;17,79,1u,e;b,17,12,1f;1i,3m,12,1e;3m,17,1e,p;b,17,12,1d;1i,17,12,1d;1i,17,12,1e;m,17" +
    ",1i,g;x,m,12,1d;m,17,1u,9;x,17,12,1d;1i,m,12,1d;m,61,1q,k;b,17,12,1c;b,31,1u,e;1t,m,12,1c;x,17,12,1b;1i,17,12," +
    "1c;1i,17,12,1c;1i,17,12,1c;1i,m,12,1b;1i,m,12,1b;17,x,1e,e;b,m,12,1b;x,17,12,1b;24,m,12,1a;17,x,12,19;17,17,12" +
    ",1h;1i,6n,12,1i;17,1i,1u,b;31,17,1n,e;2q,17,12,1c;1i,m,12,19;b,2q,2e,n;17,17,12,18;17,4u,1n,c;b,17,12,18;1i,m," +
    "12,16;1i,m,12,16;1i,m,12,16;x,17,12,16;x,1i,1u,a;m,17,12,16;1i,17,12,16;1i,17,12,15;1i,m,12,15;m,8r,1e,q;x,x,1" +
    "2,16;1i,m,12,15;x,17,12,15;1i,17,12,15;1i,17,12,14;1i,x,12,13;17,4j,2j,m;6c,m,19,z;1i,m,15,1b;m,m,w,1i;1t,3c,1" +
    "i,g;24,2q,1q,b;1t,m,10,1e;31,x,1i,f;x,x,1j,e;m,m,10,19;17,m,10,18;3m,17,1j,p;0,2f,1u,h;1i,1i,1j,l;m,48,1q,f;x," +
    "2q,1u,q;b,1t,1i,v;2q,m,15,16;0,m,1i,w;m,1t,1u,d;b,17,1i,y;1t,1t,1i,y;0,8r,1q,j;1t,m,u,15;x,1t,1i,x;1t,m,w,19;b" +
    ",24,1i,v;x,m,w,1b;3c,m,w,19;b,17,1e,m;x,m,w,18;m,m,u,12;1i,2q,1q,d;m,17,1i,o;1t,m,w,18;17,m,w,19;m,m,u,13;m,m," +
    "w,19;m,x,1d,m;m,m,w,18;0,x,1i,p;x,m,w,18;1t,x,1i,f;m,m,w,18;m,m,v,13;0,4u,1n,e;m,m,w,18;x,m,w,17;17,m,w,16;17," +
    "m,w,17;m,m,v,14;m,m,w,1b;b,79,1q,e;b,m,v,1a;0,x,1j,h;1i,m,w,1c;17,m,w,1c;17,m,w,1d;1i,x,v,1b;1t,m,w,1b;0,3c,1n" +
    ",m;17,m,w,19;1t,x,1q,j;0,3m,29,r;m,1i,1n,l;x,m,w,14;b,8g,1q,v;x,m,w,13;0,17,1e,m;m,m,v,10;0,17,1i,m;m,m,w,14;1" +
    "7,m,w,13;17,1t,1u,a;x,m,w,12;m,m,v,y;m,m,w,13;x,2q,1i,i;b,m,w,14;17,m,w,13;0,x,29,9;x,m,w,13;m,m,v,w;0,17,1i,e" +
    ";m,m,w,12;m,m,v,y;0,6y,1q,g;b,1t,1i,f;b,m,w,12;m,m,v,10;1i,m,w,12;m,m,v,x;m,m,w,12;m,m,v,y;x,x,v,10;x,m,w,12;1" +
    "i,x,v,10;17,m,v,y;17,1t,2n,a;b,m,1a,1e;x,m,1a,1l;17,17,1v,a;b,m,x,16;0,m,19,1k;m,m,1a,1i;x,m,1a,1i;17,m,1a,1b;" +
    "b,m,x,17;x,m,19,1c;m,m,1a,1c;b,3c,1s,e;m,m,1a,1b;m,m,x,13;1i,m,1a,14;x,m,1a,16;m,m,x,z;m,m,10,15;0,17,1v,a;17," +
    "m,19,16;m,m,1a,19;x,m,1a,1b;b,m,10,12;m,m,1a,1a;1i,m,19,12;1t,m,18,11;m,m,x,12;0,m,1a,15;x,m,x,13;m,m,1f,u;m,m" +
    ",x,13;x,17,x,15;m,m,1e,t;m,m,w,15;b,m,1e,z;m,m,x,13;b,17,1p,g;b,92,1s,s;b,m,x,15;0,m,1d,17;17,m,w,14;b,m,1d,13" +
    ";0,4j,1v,b;m,m,x,12;x,m,x,15;x,m,x,16;0,m,1b,13;m,m,1e,10;m,m,x,13;17,7v,1p,e;m,m,1b,v;17,m,x,13;17,m,w,13;2q," +
    "m,x,14;0,3c,1v,g;17,m,x,13;2f,3x,1d,x;m,3m,1v,i;x,x,x,15;24,m,x,12;m,m,1d,y;b,m,x,13;0,x,1j,j;m,m,1d,w;m,m,x,1" +
    "0;x,m,x,12;17,m,w,12;b,2f,1s,e;m,m,x,11;m,17,1d,o;m,17,1j,r;x,1t,1d,k;x,m,x,10;x,x,x,13;m,x,1d,a;m,m,x,10;x,m," +
    "x,12;17,m,w,z;x,m,x,v;55,5g,1j,e;x,x,x,x;17,m,x,w;x,x,x,12;17,m,x,11;x,24,x,16;1t,4u,2j,l;x,7k,1p,c;b,m,x,x;1t" +
    ",x,x,10;0,3c,1s,c;17,m,x,z;x,m,x,z;b,31,1v,a;x,m,x,y;m,x,1j,s;b,m,x,10;x,x,x,z;x,1i,1j,s;b,m,x,y;x,m,x,z;17,m," +
    "x,x;x,m,x,y;x,1t,x,z;x,1i,1j,v;1t,2f,1j,t;b,x,x,y;17,m,x,w;x,m,x,y;m,3x,1p,c;b,x,x,y;17,m,x,w;x,m,x,z;x,17,x,z" +
    ";x,sz,26,q;m,m,1a,14;x,m,1b,1b;b,m,z,1h;m,m,1b,1b;x,m,1b,1c;b,m,z,1h;m,m,1b,1e;b,m,y,1g;m,m,1b,1c;0,4u,1r,m;x," +
    "m,1b,1d;b,m,y,1e;m,m,1b,1d;x,m,1b,1b;b,m,y,1e;m,m,1b,1b;x,m,1b,19;b,m,y,1d;m,m,1b,1b;b,m,y,1f;m,m,1b,17;0,24,1" +
    "r,c;b,m,y,1d;m,m,1b,17;1i,17,1m,a;x,61,1r,m;24,m,10,1f;3m,m,10,1f;x,m,10,1e;x,m,10,1e;1t,2f,1n,k;x,j1,1r,r;2f," +
    "3c,1m,11;x,m,z,1c;1t,m,z,1c;17,1i,1m,s;m,m,z,1b;1i,31,1m,h;b,m,z,1c;b,17,1f,g;1i,m,z,1b;1t,m,z,1a;0,1t,1n,k;b," +
    "1t,1u,a;m,m,y,18;m,x,z,1a;m,x,1n,i;m,1i,z,1a;b,x,1m,k;1i,1i,z,19;0,3c,1m,k;1t,1i,z,19;17,48,1r,n;17,x,z,19;1t," +
    "6n,z,19;31,4u,1r,g;1t,1i,1u,9;24,1i,z,18;1t,1i,z,16;17,x,1m,c;m,x,z,15;17,x,1m,d;0,1i,z,16;0,av,1i,i;1t,3c,z,1" +
    "4;x,9d,1r,j;3c,x,z,z;17,17,z,y;1t,1i,z,v;1t,m,z,x;m,m,10,12;0,1i,2n,e;b,5r,1b,p;b,m,z,11;0,17,1m,c;m,m,y,11;17" +
    ",3x,z,13;0,48,1m,p;24,3m,1r,g;1t,3c,1b,o;b,gx,z,11;5g,2f,1r,9;2f,17,1i,a;1t,4j,1i,f;1i,17,1m,h;24,17,1m,d;3m,x" +
    ",1u,c;0,17,22,a;m,m,1a,1g;17,x,19,1i;17,m,12,1a;0,m,19,1e;b,1i,2l,9;1i,55,1u,d;24,x,1q,a;m,m,12,1k;x,2f,1q,g;m" +
    ",m,1e,1c;x,m,12,1k;1i,m,12,1k;0,m,1d,18;m,m,1e,17;x,m,12,1j;0,m,1d,15;17,x,12,1h;17,17,12,1h;17,2q,1q,a;1i,m,1" +
    "e,15;1i,m,1e,16;x,17,1e,17;1i,2q,1e,16;17,m,13,18;17,m,12,1d;0,1i,1u,b;m,17,1e,19;x,m,12,1f;m,17,1e,18;x,m,12," +
    "1e;m,17,1e,18;x,1i,1n,i;m,17,1e,15;b,x,12,1f;17,m,1e,10;b,x,12,1e;17,m,1e,u;b,m,12,1e;m,17,1e,q;x,m,12,1e;1i,m" +
    ",12,1e;17,17,1e,r;b,m,12,1d;17,6n,1e,12;b,m,12,1e;b,3c,1u,d;b,x,1n,d;x,m,12,1e;1i,m,12,1e;x,x,12,1e;1i,m,12,1c" +
    ";17,24,1e,w;b,m,12,1c;1i,m,12,1d;m,17,1e,t;x,m,12,1d;m,17,1e,t;x,m,12,1c;1i,m,12,1c;x,17,12,1c;1t,m,12,1c;x,8r" +
    ",1q,l;b,m,12,1c;1i,m,12,1b;17,x,1e,o;b,m,12,1e;17,x,12,1k;17,17,12,1j;1i,17,12,1h;1i,x,12,1e;1i,m,12,1b;1i,m,1" +
    "2,16;1i,m,12,13;1i,m,12,14;0,2q,1n,d;b,6c,2d,f;x,6c,1u,d;b,m,12,1a;b,17,1i,l;m,c3,1q,i;m,m,12,1b;1i,m,12,1b;17" +
    ",x,12,1a;0,17,1i,f;31,61,2d,o;x,17,1e,r;b,m,12,1a;17,17,1e,s;b,m,12,19;17,x,1e,u;b,m,12,19;x,m,1e,u;m,m,12,19;" +
    "1i,m,12,19;6c,1i,1q,9;m,x,12,19;x,m,10,1d;0,x,1z,c;b,55,2b,c;b,4u,2d,a;2q,m,15,1h;1t,m,1a,10;x,x,1a,19;2f,m,10" +
    ",1e;17,m,1c,z;3c,m,10,1a;0,17,1i,g;4u,2f,1n,c;1i,m,14,1a;0,2q,2b,e;m,m,10,1b;3c,31,1j,o;1i,m,16,1d;x,6c,1q,m;1" +
    "7,1i,1j,x;b,m,16,1a;2q,1t,1j,z;17,24,1u,c;x,m,1j,u;x,x,1j,u;1i,x,1d,p;0,2f,1j,u;2f,m,10,19;m,5g,1q,h;b,m,1j,t;" +
    "31,m,14,12;x,31,1u,a;m,1i,1j,o;24,m,14,16;m,x,1j,h;x,85,1q,e;17,1t,1i,i;3c,x,1i,f;m,m,1b,w;m,m,11,1a;b,1i,1u,a" +
    ";b,m,1b,v;m,m,10,1b;3c,m,10,18;x,x,1n,9;x,m,15,z;m,m,x,17;m,2q,1n,b;1t,m,w,1d;24,m,w,1e;17,m,w,1f;0,31,1n,c;m," +
    "m,u,1b;m,m,w,1f;24,m,w,1d;0,1i,1j,e;m,m,u,19;m,m,w,1d;17,17,1q,9;b,2f,1x,i;b,2q,2g,k;b,m,10,1a;0,1t,2l,f;1t,24" +
    ",1n,c;17,5r,1q,i;b,1i,1i,i;x,m,u,z;1i,m,1d,t;3c,17,1i,f;2q,bs,1q,n;b,17,1i,d;x,m,x,12;17,m,x,10;2f,x,1j,d;17,x" +
    ",1d,i;2f,m,u,v;31,5r,2g,l;b,3c,1s,d;b,m,1a,z;2f,m,x,1d;m,m,1a,1g;b,m,x,1f;x,m,x,1f;17,m,x,1e;17,m,w,1c;0,3c,1v" +
    ",j;0,55,2g,b;x,m,x,1b;0,m,19,1d;x,m,x,1c;x,x,19,18;b,m,w,1a;x,m,x,19;x,m,x,19;m,m,y,18;1i,m,x,15;1t,m,x,16;m,m" +
    ",1a,v;m,m,x,14;x,x,x,14;x,x,19,z;17,m,x,14;x,m,x,16;x,m,x,17;17,1i,x,1a;b,x,1k,e;1i,x,1p,b;0,5g,1s,l;17,m,x,19" +
    ";0,17,1p,a;1t,m,x,19;0,m,1a,w;m,m,y,18;b,3c,1p,c;b,m,x,18;x,m,x,19;0,m,1a,x;m,m,y,19;0,17,1v,9;m,m,x,17;m,2f,1" +
    "s,g;b,m,x,18;b,da,1v,i;m,m,x,19;x,x,x,19;b,b6,1p,h;x,m,x,18;x,x,x,18;17,m,x,17;0,2f,1s,9;x,m,x,18;x,x,x,18;17," +
    "m,x,17;x,1t,x,17;24,1i,x,17;m,24,1d,t;17,x,x,16;17,m,x,16;x,m,x,16;0,4u,1s,i;x,1t,x,16;x,1t,1d,k;17,1t,x,15;b," +
    "2q,1j,l;1t,1t,x,15;2q,x,x,15;17,1t,x,16;24,x,x,15;m,24,1p,a;b,17,y,15;17,m,x,12;x,1t,x,14;24,7v,x,19;1i,3c,1g," +
    "o;3m,1t,1g,m;24,31,2e,a;0,bh,1v,k;x,m,x,12;b,x,1d,v;b,1t,1s,e;b,m,x,13;m,m,y,12;b,m,1k,u;b,1i,x,12;b,x,1d,z;m," +
    "m,1j,y;x,m,x,13;x,x,x,11;17,m,x,12;x,m,x,12;b,x,1i,t;b,m,y,10;m,3m,x,11;1t,24,1s,e;1i,5g,1p,h;m,m,x,10;x,1t,x," +
    "10;b,x,1d,o;1t,m,x,10;x,x,x,y;17,m,x,y;x,m,x,z;b,1t,1s,9;m,x,x,y;17,m,x,y;x,m,x,y;17,m,z,v;b,x,2i,9;0,cz,1u,j;" +
    "x,x,1r,b;x,m,1b,1d;m,m,10,1c;b,m,1b,1c;m,m,10,1d;b,m,1b,1b;m,m,10,1d;b,m,1b,1c;m,m,10,1d;b,m,1b,1b;m,m,10,1c;b" +
    ",1i,1b,1a;1t,m,1b,1a;x,m,1b,1b;x,m,1b,1c;x,m,1b,1a;x,m,1b,1a;0,9d,1r,j;x,m,1b,1b;x,m,1b,1b;x,2f,1b,1a;24,m,y,1" +
    "b;m,m,1b,19;x,m,1b,19;b,m,z,19;m,m,1b,16;x,m,1b,16;x,m,1b,17;x,m,1b,17;x,m,1b,15;m,4j,1r,k;b,m,1b,16;x,2f,1b,1" +
    "5;x,m,10,1a;1t,m,10,19;0,1i,1b,14;1i,3m,1r,h;b,m,10,19;0,m,1b,14;x,m,10,19;0,m,1b,14;x,m,10,19;0,m,1b,13;x,m,1" +
    "0,18;0,m,1b,13;x,x,1b,11;17,17,1b,13;1i,m,10,19;0,x,1b,12;0,8g,1r,f;17,m,1b,11;b,1i,z,18;1i,31,1b,12;b,m,z,18;" +
    "1t,m,z,19;17,55,1b,12;1i,1i,z,18;1t,m,z,17;x,m,z,18;x,m,1c,10;0,ak,z,19;4j,3x,1r,d;31,m,1c,y;3c,lr,z,1a;6c,x,1" +
    "r,9;24,m,1c,u;4j,9z,1y,i;0,iq,2h,j;3x,3m,1r,9;31,3c,1n,b;24,61,z,1a;b,48,1r,j;55,1t,1i,e;b,3c,1r,g;m,7v,z,1a;8" +
    "5,gb,2d,l;17,m,1a,1j;m,m,19,1k;31,m,19,1e;4u,2f,1q,c;31,m,12,1b;1i,m,12,1b;x,x,1e,14;m,m,12,1c;1i,m,12,1c;17,m" +
    ",1e,11;b,m,12,1b;1i,m,12,1b;m,17,1e,11;b,17,12,1d;17,x,1e,10;b,17,12,1c;17,17,1e,10;b,17,12,1d;17,17,1e,10;b,m" +
    ",12,1c;17,m,1e,z;b,17,12,1c;17,m,1e,y;b,m,12,1c;0,85,2d,g;x,2q,12,1d;31,2q,12,1e;31,17,12,1e;17,17,1e,x;b,m,12" +
    ",1e;x,1t,12,1d;1t,17,1e,s;b,m,12,1f;x,17,12,1e;1i,17,12,1f;1i,17,12,1e;1i,85,12,1d;8g,55,12,1e;5g,48,12,1d;4j," +
    "ui,12,1c;6y,2f,22,b;17,9o,2l,b;bh,1i,1q,a;8r,2f,1n,a;24,2q,2e,c;2q,x,1a,1b;m,m,15,1c;m,m,10,1c;m,m,14,1d;1i,m," +
    "1a,17;2f,m,10,1c;m,m,14,1d;m,m,10,1b;4j,m,10,1c;4j,m,10,1c;4j,m,10,1c;m,m,14,1a;m,m,10,1b;17,m,10,1a;x,2f,1q,c" +
    ";17,m,10,1c;17,m,10,1b;17,m,10,1b;m,1t,1u,c;7v,m,14,17;55,m,10,1a;m,48,1n,c;3x,m,10,1a;m,m,14,15;m,m,10,1a;61," +
    "x,1i,b;b,2q,1q,9;1i,m,10,19;2f,m,10,17;4j,x,1j,g;31,x,1j,f;b,m,10,17;17,m,10,17;1i,61,1n,e;b,2f,1x,f;0,31,2g,i" +
    ";x,1t,2l,9;1t,m,10,15;4j,3x,1n,e;31,m,13,z;5r,m,13,10;m,31,1n,a;6y,4j,2g,n;17,m,1a,1k;17,m,1a,1g;x,m,1a,1i;x,m" +
    ",1a,1l;x,x,1a,1l;17,m,1a,1k;b,5r,1s,k;m,m,1a,1l;17,m,1a,1g;1t,m,1a,1l;1i,m,19,1m;x,m,19,1j;m,m,1a,1l;1i,m,19,1" +
    "l;x,m,19,1i;m,m,1a,1l;m,m,x,u;0,m,19,1l;x,m,19,1j;x,6c,19,1j;6n,2q,19,1f;2f,4u,1s,e;b,m,x,y;b,m,19,1e;x,x,19,1" +
    "d;1t,m,x,y;b,m,19,1c;x,x,19,1e;x,m,x,y;b,m,19,1c;x,2q,19,1d;1t,m,x,y;17,1t,19,1d;24,m,19,1b;x,2q,19,1c;31,m,19" +
    ",1d;x,m,x,x;0,2q,19,1e;31,1t,19,1f;24,m,x,v;0,m,19,1d;b,17,1j,9;m,ce,19,1e;24,m,x,w;31,m,x,v;24,m,x,u;b,17,1j," +
    "g;2q,m,x,x;2f,m,19,17;x,1t,19,1a;1i,x,x,z;m,m,19,16;m,m,x,v;b,x,19,19;17,m,19,18;m,x,x,x;b,m,19,17;x,x,19,18;x" +
    ",24,2e,g;0,b6,1v,d;x,m,x,x;0,3m,1s,a;b,m,19,17;x,x,19,19;x,m,x,v;b,m,19,17;x,m,19,18;x,m,x,t;0,x,19,16;x,m,x,u" +
    ";b,2q,19,17;1i,m,x,x;b,x,1s,9;x,m,x,v;b,m,19,16;x,1t,19,17;x,m,x,t;17,2q,1s,c;0,3m,19,16;x,2q,1j,h;x,17,x,w;24" +
    ",m,19,18;x,m,x,w;0,m,19,16;m,m,1a,17;m,m,19,18;x,m,x,u;0,m,19,17;x,1t,19,17;1t,m,1a,11;x,m,10,y;0,m,1a,14;m,b6" +
    ",1u,k;1t,m,1b,1g;b,1t,1r,e;b,m,10,1e;b,1i,1b,1f;m,m,10,1c;x,m,10,1e;b,m,1b,1d;x,m,1b,1d;x,m,1b,19;x,m,1b,1a;b," +
    "m,1i,x;m,m,1b,18;x,m,1b,17;0,17,1r,h;x,m,1b,14;b,m,z,1f;b,61,1r,j;b,m,1b,16;x,m,1b,14;b,b6,1u,m;m,m,1b,14;x,m," +
    "1b,14;x,m,1b,16;b,m,z,1g;m,m,1b,18;x,m,1b,17;x,m,1b,18;x,2f,1b,18;b,m,z,1e;x,m,z,1e;1i,2f,1b,1a;24,m,z,1d;b,3m" +
    ",1r,d;b,2f,1b,1d;x,m,10,1a;1t,m,10,19;0,m,1b,19;x,1i,1b,17;0,55,1m,x;x,m,10,19;x,m,10,1a;0,m,1b,14;x,m,10,18;0" +
    ",m,1b,13;x,m,10,19;0,m,1b,10;x,m,1b,z;x,m,10,18;0,m,1b,y;0,24,1m,u;0,2q,1r,k;x,m,10,18;x,m,z,17;m,3x,1m,l;1t,m" +
    ",z,18;m,3c,1r,b;b,x,z,17;1i,m,1c,t;b,48,1m,k;1i,m,1c,u;b,m,z,19;m,m,1c,v;x,m,1c,w;17,m,z,19;b,1i,1m,j;0,4u,1r," +
    "k;m,1i,z,18;1t,3c,z,19;3m,ak,z,19;31,x,1m,c;3x,x,1m,i;x,6n,1r,g;17,1i,1i,j;1i,9z,1b,16;b,1i,z,16;1t,3x,z,14;b," +
    "x,1i,j;3x,24,z,y;1t,85,1r,g;m,1i,z,12;x,3m,2b,m;x,m,z,17;b,1i,1m,j;b,x,1b,s;b,m,z,17;0,48,1u,d;x,f3,z,1b;b,24," +
    "1m,w;2f,1t,1m,w;31,8r,1r,m;3m,17,1m,b;3c,x,1m,c;1i,2q,2b,b;17,55,z,1a;1i,3x,1r,i;17,x,1m,9;2q,17,1m,g;b,x,19,1" +
    "n;0,da,2d,o;31,m,1a,1i;x,m,1a,1c;3c,1t,19,18;17,m,12,13;1i,m,12,1b;1i,m,12,1d;0,1t,1u,9;x,2q,12,1i;2q,m,1e,17;" +
    "b,17,12,1k;m,m,1d,16;x,17,12,1i;17,x,1m,9;b,24,12,1h;2f,x,1m,c;0,17,12,1e;17,x,1e,11;b,17,12,1b;m,55,1u,g;x,m," +
    "12,1d;m,79,2d,e;x,m,12,1c;1i,17,12,1d;17,61,1q,l;b,m,12,1d;1i,24,12,1d;2f,17,12,1c;17,x,1n,d;b,17,12,1d;b,1t,1" +
    "u,a;17,17,12,1c;1i,2q,12,1e;2q,m,1e,x;b,55,12,1f;2q,31,1u,d;b,2f,2d,9;1t,6c,1n,m;m,2q,12,1f;m,17,1i,c;1i,24,1u" +
    ",h;x,55,12,1f;5g,5r,12,1f;61,c3,12,1j;2f,24,1n,e;85,x,1n,9;1i,2q,1i,r;b,3m,12,1b;x,5r,1q,f;1t,17,1i,o;17,ht,12" +
    ",1a;17,x,1u,9;0,1i,2l,a;17,1i,1n,g;17,2f,1q,e;9o,2q,1i,a;61,m,1a,1h;31,m,14,18;b,m,1a,19;17,m,1a,19;1t,m,15,1c" +
    ";55,m,y,19;24,m,19,1c;61,4j,1u,d;b,m,15,1e;17,m,15,1c;1t,24,1j,h;m,m,16,1n;24,m,16,1l;0,3c,1u,j;m,17,1i,v;m,m," +
    "16,1j;17,m,16,1j;2q,1t,1i,s;m,m,15,1c;m,2q,1q,c;1i,x,1j,u;1i,3x,1n,h;1i,17,1i,n;m,m,14,16;m,m,10,1a;x,17,1i,q;" +
    "1t,m,15,1b;m,1t,1j,q;17,3x,1q,e;17,1t,1j,l;17,m,18,1c;4j,m,y,17;17,m,19,13;17,48,1n,h;1i,m,15,1a;1i,17,1i,f;b," +
    "m,10,16;3x,m,16,1i;3x,1t,1n,c;b,m,17,16;1i,x,1i,i;0,31,1q,d;1t,24,1j,f;2q,og,26,t;b,48,2p,d;b,m,y,12;m,17,1n,g" +
    ";1i,2q,1q,f;x,17,1i,o;1t,61,1u,g;b,m,15,14;b,17,1i,p;x,24,1n,h;m,m,10,16;x,2f,1i,o;b,5g,1q,i;m,x,1n,f;1i,m,10," +
    "14;m,x,1i,g;x,m,16,13;17,m,16,17;24,5r,1q,g;b,1t,1u,d;b,m,15,14;2q,m,18,19;m,m,1d,t;48,3c,29,k;b,p2,2l,m;b,m,1" +
    "a,1e;b,m,w,14;m,m,1a,1l;1i,m,x,16;0,m,19,1i;x,m,x,17;m,m,1a,1g;0,1i,1s,9;17,m,1a,1c;b,m,x,17;1i,m,y,17;0,m,1a," +
    "1d;m,m,19,1d;x,m,x,14;x,m,x,13;x,m,19,15;m,m,1a,18;x,m,1a,1a;17,4u,1s,b;b,m,19,15;m,m,1a,17;m,m,x,y;b,m,1a,19;" +
    "b,m,10,12;m,m,w,10;0,m,1a,17;1i,m,19,10;2f,m,x,11;x,m,x,14;0,m,1a,z;24,m,x,15;24,m,x,13;m,2q,1s,j;b,m,x,15;0,1" +
    "i,1d,15;17,m,w,14;x,m,x,13;x,m,x,15;x,3x,1s,m;17,m,x,13;x,1i,x,14;m,5r,1p,f;1i,m,1d,t;x,2q,1d,z;x,55,1s,k;m,1i" +
    ",1j,p;17,m,y,16;x,3m,1p,g;m,m,x,10;1i,m,x,14;1i,m,x,12;m,x,1d,10;b,x,x,13;1i,1t,1d,12;m,m,x,11;24,m,x,12;b,4j," +
    "1s,f;m,m,x,12;m,m,1d,x;m,1i,1v,b;b,3m,1d,y;m,m,x,11;x,x,x,14;17,m,x,11;x,m,x,z;x,x,x,13;17,m,x,z;x,m,x,11;24,m" +
    ",x,y;b,17,1l,f;m,m,x,u;2f,x,1g,g;b,1i,1l,g;48,24,1s,9;b,m,x,v;17,17,x,11;1i,x,x,13;17,1t,2b,a;17,bs,2n,e;x,x,x" +
    ",z;0,92,1s,o;m,m,1k,v;17,m,1j,10;b,m,x,10;x,m,x,11;0,m,1j,10;m,m,y,z;m,m,w,y;b,m,1j,u;m,1t,x,11;m,2f,1j,u;24,x" +
    ",x,10;b,24,2b,g;1t,x,1j,q;b,m,x,z;x,x,x,y;17,m,x,x;x,m,x,x;m,1t,1j,p;m,m,w,z;x,m,x,v;x,1t,x,y;24,m,x,x;x,m,x,y" +
    ";x,17,x,y;b,x,1g,f;m,qv,26,r;3c,m,1b,19;0,x,1r,9;3c,m,10,1i;1t,m,10,1h;x,m,10,1g;x,m,10,1g;b,m,1b,z;x,m,1b,10;" +
    "m,m,10,1d;x,m,10,1e;x,m,10,1c;x,m,10,1b;1i,17,1b,w;1t,5r,1r,m;b,1i,1i,a;b,2q,1b,x;31,1i,1b,v;x,m,y,1a;x,m,y,1e" +
    ";x,17,1u,9;b,m,z,1f;m,m,y,1f;17,17,1i,e;0,5g,1r,e;b,b6,1m,p;m,m,z,1e;1i,x,z,1e;x,m,y,1d;1i,24,1u,c;b,m,y,1c;m," +
    "x,z,1f;17,m,y,1d;m,x,z,1e;17,m,y,1c;b,x,1r,a;x,1t,z,1e;0,79,1u,h;24,8g,z,1e;17,av,1r,q;1t,x,1m,j;5r,1i,z,1b;1t" +
    ",1i,z,1b;1t,24,z,1c;17,61,1r,q;17,m,z,1a;17,4j,z,1a;4j,x,1n,i;b,m,z,14;m,24,1r,b;b,m,z,11;x,m,z,10;0,17,1m,f;x" +
    ",m,z,12;x,m,z,z;1t,m,z,z;b,3x,1n,e;m,m,z,x;x,m,z,z;x,m,z,x;x,m,z,10;x,m,z,z;x,m,z,11;m,m,y,11;0,17,2a,k;m,4j,z" +
    ",15;24,x,2a,9;0,4j,1m,x;2q,c3,z,15;17,1i,1r,a;17,17,1m,k;1i,17,1m,k;17,cz,1r,l;b,17,1m,j;24,x,1m,a;b,1t,2a,9;1" +
    "t,x,1u,9;2q,1i,z,12;1t,2f,z,11;b,x,1g,h;m,x,1m,b;1i,17,1m,m;b,x,z,11;m,x,1i,f;x,3m,2d,d;0,j1,2p,p;b,m,19,1m;0," +
    "1i,1q,e;1i,m,19,1j;m,x,1a,1h;x,m,19,1f;m,x,1a,1f;x,m,19,1d;1i,48,2d,c;4u,m,13,1d;2f,m,1e,16;b,17,12,1g;17,m,1e" +
    ",17;b,m,12,1h;x,2q,12,1h;m,m,1d,y;2f,17,12,1g;1i,17,12,1f;17,17,1e,13;b,17,12,1b;x,48,1q,l;b,m,1e,v;b,m,12,1b;" +
    "1i,m,12,1b;b,3c,1u,h;17,17,12,1c;17,17,1e,14;b,m,12,1c;x,17,12,1c;0,8r,1q,j;17,48,1u,g;m,17,1e,14;b,m,12,1c;x," +
    "17,12,1e;17,17,1e,14;b,17,12,1f;17,2q,1e,13;b,17,12,1d;1i,m,12,1c;x,1t,12,1d;x,6c,1u,h;m,x,1n,c;m,m,12,1f;m,17" +
    ",1i,l;b,17,12,1d;b,3c,1q,b;17,2q,12,1f;m,17,1i,n;2f,24,12,1e;17,24,1u,c;17,17,12,1d;m,3x,1q,b;x,17,12,1d;1i,2q" +
    ",12,1d;x,1t,1u,a;24,5r,12,1f;3c,17,1u,b;2f,x,13,1c;x,av,12,1m;3m,24,1u,b;31,1t,1n,d;3m,2q,2e,l;b,1t,1q,f;m,aa," +
    "12,1c;b,2f,1u,e;m,x,1n,g;17,24,1n,j;1t,3m,1q,f;x,2f,1u,9;3c,48,1n,i;2f,ce,12,1a;3m,17,1q,b;61,2f,1n,d;2f,5g,2j" +
    ",g;2f,1t,1u,c;b,m,19,1c;48,3m,1q,9;b,m,1d,16;17,m,10,1d;1i,m,14,14;2f,m,14,1b;m,m,10,1a;0,m,1d,14;17,m,1d,10;1" +
    "7,m,1d,u;31,x,1i,b;0,4u,1n,c;1i,m,10,1a;2f,x,1u,a;x,m,1c,t;b,x,1j,k;17,x,1n,i;17,1i,1q,l;m,55,1u,m;m,x,1j,u;x," +
    "24,1n,i;2f,24,1n,j;1i,x,1i,t;m,m,10,16;17,3c,1q,i;b,m,13,17;2q,m,10,1a;m,1t,1i,r;m,m,10,1c;17,48,1u,h;b,6c,1q," +
    "d;b,17,1i,u;2q,m,10,18;17,m,10,1a;0,m,1d,v;1t,x,1i,r;1t,m,1i,t;x,17,1i,t;1t,17,1i,r;2f,m,1c,v;b,m,10,19;1i,x,1" +
    "j,f;17,2q,1j,f;b,m,11,17;1i,m,10,17;1i,55,1n,k;m,31,1e,y;3x,1i,1j,l;x,x,1n,c;b,17,1e,l;1i,17,1e,t;1i,m,w,1b;17" +
    ",m,w,1b;1i,x,1q,b;b,3c,29,l;b,17,1j,i;0,kj,2l,o;x,3c,1n,i;b,m,10,15;m,x,1c,t;2f,m,t,10;0,gb,1q,n;1i,x,1d,t;7v," +
    "17,1i,d;24,m,12,10;x,17,1j,k;2f,17,1e,d;17,m,u,x;24,x,1i,f;x,m,x,14;m,m,1a,16;1i,m,19,1i;m,m,1a,1f;b,m,x,1d;m," +
    "m,1a,1g;b,m,x,1e;b,m,19,1h;m,x,x,1f;b,m,19,1i;x,m,x,1e;x,m,19,1c;b,m,w,1c;0,24,24,a;b,m,1a,1e;m,m,x,1c;x,m,x,1" +
    "c;0,1t,1s,9;m,m,1a,15;x,m,1a,16;1i,m,x,19;m,m,y,19;m,m,19,11;x,m,x,15;1i,m,y,15;b,m,19,11;17,m,x,13;x,x,x,14;x" +
    ",m,19,10;17,m,x,14;24,m,x,16;x,m,x,18;x,m,x,19;m,gm,1p,m;m,m,x,16;m,m,1a,10;b,m,x,18;x,m,x,19;b,92,1s,l;m,m,x," +
    "19;m,m,y,17;m,m,1a,y;0,1i,x,19;1t,x,x,19;17,1i,x,19;24,m,x,17;x,m,x,18;x,m,x,17;x,x,x,18;b,1t,1s,b;x,m,x,17;17" +
    ",m,x,15;0,x,1j,a;x,m,x,16;0,48,1s,e;x,m,x,17;b,5g,1p,g;x,m,x,15;x,m,x,17;b,48,1d,s;m,m,x,16;x,1t,x,16;17,17,1j" +
    ",p;x,m,x,16;x,x,x,16;0,17,1j,n;17,m,x,16;b,1i,1d,o;b,2q,1v,d;b,x,x,15;b,1t,1j,k;x,m,x,13;x,m,x,16;m,31,1s,d;b," +
    "x,x,16;m,1t,1d,o;17,x,x,15;x,2q,1d,v;m,m,x,14;17,m,y,14;x,1t,y,14;24,m,y,11;m,2f,x,16;2q,79,x,1b;b,17,1g,i;24," +
    "3m,1g,j;3x,17,1g,e;b,79,2j,l;x,1i,1p,i;b,m,y,11;m,x,x,11;0,bh,1s,v;1i,m,y,12;0,m,1i,u;m,m,x,12;x,1i,x,13;17,17" +
    ",1g,z;b,3m,1p,b;b,x,x,12;x,m,y,10;m,1i,x,11;1t,1t,x,12;24,m,x,10;0,m,1g,u;x,m,x,10;x,x,x,11;17,1t,x,10;m,55,1s" +
    ",a;1i,x,1v,a;0,1i,x,z;1t,1i,x,10;1t,x,x,z;17,x,x,y;17,tl,26,p;m,x,1n,c;0,3m,2p,b;x,m,y,1b;m,m,1b,1c;m,m,10,1c;" +
    "b,m,1b,1a;m,m,10,1d;b,m,1b,19;x,m,1b,1a;x,m,1b,1a;b,61,1u,g;m,m,1b,19;x,m,1b,1a;x,m,1b,1a;x,m,1b,19;x,m,1b,1b;" +
    "x,m,1b,1a;x,m,1b,18;x,2f,1b,19;b,m,z,1e;1t,m,z,1e;m,m,1b,19;b,m,z,1f;0,17,1r,9;m,m,1b,19;x,m,1b,18;b,m,z,1e;m," +
    "1i,1b,18;b,m,z,1d;x,m,z,1c;m,m,1b,19;b,m,z,1d;m,m,1b,18;b,m,z,1b;m,1i,1b,17;b,m,z,1d;1i,m,1b,1b;b,m,z,1a;m,3c," +
    "1b,1b;b,m,z,1a;0,4j,1r,l;1i,m,10,1b;b,85,1m,t;x,4j,1u,j;m,m,10,1b;0,m,1b,18;x,m,10,1a;0,1i,1b,17;x,m,z,19;x,m," +
    "1b,13;x,m,1b,10;b,pz,1r,l;m,1i,1b,y;m,x,z,18;17,m,10,18;m,m,1c,u;0,1i,z,18;m,1t,1m,k;b,m,1c,u;x,m,1c,u;b,17,z," +
    "19;m,m,1c,u;b,24,1m,e;m,17,1c,t;1t,m,z,18;0,85,1u,f;m,m,1c,t;b,m,z,18;x,m,z,18;0,4u,1m,n;x,m,z,17;x,m,z,18;x,m" +
    ",z,17;x,m,z,18;x,m,z,17;m,1t,1m,c;b,1i,z,18;1t,2f,z,19;2q,m,z,18;x,5r,z,1a;3m,17,1m,b;24,17,1m,i;b,m,z,18;x,3m" +
    ",z,17;17,1t,1u,9;2q,5g,z,12;m,61,1b,12;55,m,z,z;x,m,z,17;0,m,1c,z;0,2q,1m,d;x,1i,z,1a;1t,kj,z,1b;b,2q,1r,a;x,1" +
    "7,1m,c;1t,17,1m,k;24,17,1m,d;48,ak,1r,l;1i,17,1m,d;aa,x,19,1m;m,3c,1u,c;2q,m,19,1d;x,17,19,1e;17,m,1a,19;m,x,1" +
    "9,1b;17,17,19,1a;x,5g,1u,f;1t,m,12,1a;1i,m,12,1f;0,m,1d,11;m,m,1e,17;b,17,12,1h;m,m,1d,15;x,24,12,1i;m,m,1d,12" +
    ";b,3x,1u,g;1i,17,12,1j;m,x,1d,w;x,2q,12,1i;31,17,12,1e;1i,m,12,1b;x,x,1e,11;m,m,12,1b;1i,17,12,1c;0,92,1u,m;1i" +
    ",17,12,1d;17,61,1n,f;b,m,12,1c;17,x,1e,w;b,17,12,1c;17,17,1e,10;b,m,12,1d;x,17,12,1c;1i,17,12,1e;x,17,1q,a;m,1" +
    "7,12,1d;1i,m,12,1e;x,2q,12,1e;2f,31,1q,e;m,17,12,1e;1i,2q,12,1d;m,5g,1n,d;2f,85,12,1e;2f,x,1f,c;3x,3x,1u,e;24," +
    "5r,12,1d;5r,m,13,1a;m,b6,12,1j;3m,17,1n,a;6y,6n,2d,m;x,31,21,a;0,iq,12,1c;b,17,1i,s;4u,3x,1u,l;6c,1t,1u,c;0,55" +
    ",2d,m;7k,1t,1i,a;0,3m,12,19;3m,6c,1z,b;1i,m,19,1f;m,3x,2d,d;m,m,19,1e;m,m,15,1g;31,m,1d,y;24,m,10,1f;m,m,13,1e" +
    ";3c,m,14,18;m,m,10,19;0,m,1d,11;17,x,1d,11;b,2q,1q,f;x,m,1d,w;2q,m,14,1c;17,m,14,1b;m,m,10,1a;b,3m,1u,h;1t,m,1" +
    "c,t;17,m,11,1d;0,av,1q,m;3m,1t,1i,x;2f,1t,1i,w;2f,17,1i,v;17,m,1d,t;x,17,1n,m;m,x,1i,v;17,m,11,1b;0,1i,1q,a;3c" +
    ",3m,1q,f;m,m,15,17;m,x,1i,q;31,m,15,16;0,1t,1n,d;17,m,14,19;x,17,1j,m;24,24,1j,k;x,m,1a,w;3c,m,1c,u;0,3x,1u,b;" +
    "m,m,1a,z;17,m,1a,t;0,3m,1n,c;3x,x,1j,d;m,m,15,11;x,55,1j,j;1i,m,u,16;m,m,w,1b;2f,4j,1q,f;b,m,u,17;m,m,w,1c;m,m" +
    ",u,18;b,x,1e,t;b,m,w,1d;1i,x,1e,s;m,m,w,1c;b,m,1d,v;b,m,u,16;b,4u,1n,i;b,m,w,1b;m,m,u,19;17,2f,1x,g;0,3c,2g,h;" +
    "b,17,2l,a;2q,x,1j,m;3c,4j,1u,k;31,x,1i,i;1t,1t,1i,m;0,3x,1q,c;m,x,1d,s;24,1t,1i,i;17,17,1n,c;17,17,1i,f;b,24,1" +
    "u,h;x,1t,1q,d;1i,24,1n,c;1i,m,u,w;x,m,w,y;24,m,w,13;0,m,1a,1c;0,5g,1s,r;0,5g,2g,k;17,m,1a,1m;17,m,1a,1e;1t,m,1" +
    "a,1j;x,x,1a,1j;m,1i,1v,b;1i,m,1a,1i;0,4u,2g,c;x,x,1a,1j;24,m,1a,1k;m,3c,1s,f;m,m,1a,1g;b,m,x,11;1i,m,1a,1m;1i," +
    "m,19,1m;x,1t,19,1n;17,m,x,11;x,79,19,1m;5r,m,11,16;1i,1t,1p,f;b,1t,19,1h;b,if,1s,q;1t,m,19,1d;x,x,19,1h;17,m,1" +
    "9,1g;x,m,19,1e;x,x,19,1h;17,m,19,1f;m,m,x,w;0,m,1j,u;b,x,19,1g;x,3c,1p,d;b,m,19,1f;0,17,1j,l;x,1t,19,1g;24,31," +
    "19,1e;b,17,1p,d;b,m,x,w;m,m,1j,x;b,m,x,y;m,17,1j,t;17,x,19,1d;b,m,x,w;x,2f,1j,p;x,m,19,1a;m,x,1a,1c;m,m,x,w;m," +
    "1i,1j,m;b,m,19,1c;m,m,1a,1d;x,17,1j,o;b,m,1a,19;b,m,x,w;x,5r,1j,o;m,m,1a,1g;m,m,x,u;x,m,19,1g;1t,1i,1s,9;b,m,x" +
    ",w;0,m,19,1h;x,1t,19,1g;24,m,x,v;0,m,19,1d;x,x,19,1e;17,m,x,x;0,m,19,1a;m,m,1a,18;b,m,x,y;b,3x,19,1d;1t,m,x,11" +
    ";m,m,z,15;1i,m,x,13;b,1t,19,1a;m,m,x,13;x,1t,x,15;m,1i,19,17;1t,x,19,17;0,17,x,15;1t,2q,x,17;m,24,1p,a;m,x,19," +
    "1b;m,x,1s,e;0,2f,1v,k;m,m,19,1b;m,m,x,v;b,61,1p,i;x,48,1s,j;m,m,1a,1c;0,m,1k,u;0,9z,1v,k;b,m,x,w;b,m,19,1c;m,m" +
    ",1j,10;x,m,1a,19;m,m,1k,w;b,m,1a,17;b,m,x,u;m,24,2e,9;m,m,18,14;b,3m,1s,o;b,m,1a,15;b,m,x,t;m,m,1a,15;b,m,x,v;" +
    "x,m,1a,14;x,m,1a,13;0,x,x,y;17,m,1j,w;b,m,19,z;b,31,1s,i;b,m,1a,14;b,m,1j,u;x,m,x,t;0,17,1j,t;b,m,19,12;x,7k,1" +
    "9,1b;1i,x,1j,r;b,m,x,t;17,2q,1s,h;m,m,x,w;31,x,x,x;17,m,19,16;m,17,1u,c;b,m,18,15;m,m,x,19;m,x,1a,1a;m,m,10,1c" +
    ";x,m,10,1d;b,m,1b,15;m,1i,1n,p;b,m,1b,15;x,m,1b,18;m,3c,1n,s;b,m,1b,16;x,m,1b,19;x,3c,1b,1b;3m,2f,1b,1c;24,m,z" +
    ",1e;m,2f,1b,1d;2q,1i,1b,1b;17,m,z,1f;b,1i,1n,b;b,m,1b,1a;x,m,1b,19;b,m,z,1f;m,m,1b,17;x,m,1b,17;b,m,z,1f;m,17," +
    "1b,16;b,m,z,1e;17,x,1b,14;m,m,z,1c;0,8g,1u,d;b,1t,1r,b;1i,1t,1m,n;m,m,1b,v;x,m,10,1a;0,2f,1r,b;m,1i,1m,m;1t,1i" +
    ",1m,i;b,m,10,19;0,m,1b,x;x,x,z,17;0,55,1r,j;x,m,1b,v;b,m,z,18;0,1t,1m,m;m,m,1b,w;x,m,10,17;0,m,1b,w;m,1i,1m,m;" +
    "b,m,z,17;x,m,10,19;0,nk,1b,15;x,17,z,18;0,1t,1m,l;1i,m,z,18;0,24,1r,d;0,24,1u,d;x,m,z,18;0,17,1m,h;x,m,z,18;x," +
    "m,z,16;0,1i,1m,i;x,m,z,18;x,1i,z,18;0,2q,1r,h;0,3c,1m,g;1t,1i,z,18;1t,m,z,18;x,m,z,19;x,m,z,17;x,1i,z,19;1t,8g" +
    ",z,19;m,31,1r,e;x,17,1m,c;4j,1t,1u,g;2q,x,z,17;17,2q,z,15;31,4u,z,14;1i,x,1n,e;3m,x,z,10;17,m,z,16;0,bs,1y,o;b" +
    ",k8,2h,k;m,mn,z,1a;24,1i,1m,y;1t,1t,1m,10;2f,2q,1n,o;1t,m,1c,y;3x,17,1i,h;3x,2f,1y,a;17,1i,1i,k;17,x,1m,e;48,1" +
    "i,1a,1g;0,4u,2d,t;x,1t,26,a;17,17,19,1g;1t,m,1a,1g;2f,m,12,1f;x,x,1m,g;m,m,12,1h;b,1t,2d,b;0,24,1u,e;m,m,1d,18" +
    ";m,m,1e,1b;b,x,1m,g;m,m,12,1i;0,m,1d,18;x,x,1m,m;m,m,12,1i;0,m,1d,16;1i,m,12,1h;0,m,1d,13;1i,m,12,1g;0,m,1d,y;" +
    "b,48,2d,k;x,x,12,1e;0,x,1m,f;x,m,1e,15;m,1i,1u,b;m,x,1e,15;b,17,1m,e;x,3m,1e,18;b,x,1n,f;2f,x,1n,e;17,1t,1e,1c" +
    ";b,m,13,19;17,m,12,1e;0,x,1n,m;m,17,1e,1b;m,1t,1n,h;b,m,12,1e;m,17,1e,1a;x,m,12,1d;0,x,1m,j;m,m,1e,17;m,x,12,1" +
    "e;b,5g,2d,d;b,3m,1u,h;b,24,1e,12;m,x,12,1f;17,m,12,1e;1i,m,12,1e;b,3c,1q,c;17,m,12,1e;17,17,1e,v;b,m,12,1e;17," +
    "17,1e,w;b,m,12,1e;17,2q,1e,11;0,8g,1u,j;b,m,12,1d;17,x,12,1d;17,17,12,1d;31,m,12,1d;1i,m,12,1d;m,17,1e,y;x,m,1" +
    "2,1d;m,17,1e,v;x,m,12,1c;1i,m,12,1c;17,x,12,1d;17,1t,1n,b;1i,17,12,1c;1i,17,12,1c;1i,m,12,1c;1i,m,12,1d;m,17,1" +
    "u,9;b,31,1e,u;b,2f,12,1l;2q,x,12,1h;17,3x,1n,h;b,x,12,1d;1i,m,12,19;1i,m,12,12;x,x,1n,h;0,24,1q,j;2q,1t,1q,e;m" +
    ",17,1i,n;b,m,12,1b;17,17,1i,m;b,m,12,1a;1i,m,12,1b;m,17,1i,m;0,55,1q,g;x,m,12,1b;17,x,12,1a;3m,17,1n,9;m,m,12," +
    "18;1i,m,12,19;1i,m,12,1b;m,5r,1e,r;x,m,12,18;2q,x,12,19;17,x,12,18;1i,m,12,19;1i,x,12,19;x,x,1j,g;b,m,y,19;0,m" +
    ",1b,y;2f,m,19,17;m,x,1u,l;m,m,x,1i;2f,x,1u,j;17,31,1u,k;b,m,15,1c;2f,m,13,1f;1i,x,1d,t;17,m,10,1f;b,17,1i,d;x," +
    "m,10,1e;m,m,13,1a;m,x,1i,e;x,17,1u,c;24,17,1i,e;x,3x,1n,h;m,m,10,1a;3m,x,1j,j;x,x,1n,d;m,1i,1j,h;m,2q,1q,j;m,6" +
    "y,1u,m;m,x,1i,u;1i,x,1n,i;17,m,16,17;0,x,1q,c;0,5r,1n,h;4j,m,u,16;24,x,1n,f;0,2q,1u,g;m,m,w,1a;0,24,1i,y;17,m," +
    "w,1a;17,m,w,1b;b,48,1q,a;1t,m,w,19;x,2f,1j,s;x,m,u,12;1t,24,1j,s;b,31,1q,c;1t,m,w,19;1t,m,u,14;0,x,1d,q;m,m,w," +
    "19;m,x,1i,q;m,m,w,19;x,m,w,18;m,x,1n,b;m,m,w,17;0,17,1i,l;17,m,w,17;17,m,w,18;24,m,w,16;b,x,1j,e;x,m,w,17;b,24" +
    ",1q,d;b,m,v,16;m,m,w,1b;1i,m,v,19;m,m,w,1c;x,x,1d,i;b,m,w,1c;0,1t,1n,c;m,m,v,18;m,x,1d,f;1t,17,1u,a;b,m,w,19;1" +
    "7,m,w,17;x,x,1e,l;b,m,w,15;1t,1i,2l,d;0,2f,1x,g;0,2q,2g,h;b,17,1j,i;x,24,1n,i;b,m,w,14;17,m,w,13;b,24,1j,q;b,m" +
    ",v,z;m,m,w,14;m,m,v,13;m,m,w,15;17,55,1x,9;x,m,w,13;m,m,v,y;m,m,w,14;x,24,1n,e;b,m,w,13;x,1i,1i,m;17,m,w,11;17" +
    ",m,w,12;0,24,1i,j;m,48,1q,e;m,m,w,12;1i,m,v,x;b,x,1i,h;b,m,w,11;17,m,w,12;m,m,v,w;b,x,1i,a;0,5g,1n,f;m,x,v,11;" +
    "x,m,w,11;1i,m,v,v;m,m,w,11;m,m,v,x;x,55,2g,k;0,ei,1s,p;m,m,1a,1e;x,m,1a,1m;1i,m,19,1m;1i,m,1a,1j;m,3x,1v,j;m,m" +
    ",1a,1f;b,m,x,17;x,m,19,1e;0,4j,2g,a;m,m,1a,1d;x,m,1a,1c;m,m,x,13;1i,m,1a,13;x,m,1a,12;x,m,1a,18;1i,m,19,18;m,m" +
    ",1a,19;x,m,1a,1d;1i,m,19,18;b,m,x,w;m,m,19,15;1t,m,18,11;m,m,x,11;x,m,x,15;0,m,1a,14;m,m,1f,w;m,m,x,13;x,17,x," +
    "16;17,m,w,16;x,m,x,13;0,dw,1s,p;x,m,x,13;0,m,1d,16;x,m,1d,15;b,m,w,14;x,m,x,11;1i,x,1v,a;x,m,1e,z;m,m,x,13;x,x" +
    ",x,13;x,3c,1p,f;17,m,x,12;1i,24,1j,h;24,3c,1p,f;b,m,x,13;17,m,x,11;x,x,x,14;0,3m,1s,l;b,24,1v,c;x,m,x,12;m,17," +
    "1d,v;b,m,x,14;x,m,x,13;b,24,1d,y;b,m,y,15;m,m,x,12;x,m,x,12;m,2q,1d,11;b,x,x,14;24,1i,x,13;m,1t,1d,z;m,3c,1j,o" +
    ";x,m,x,11;1i,m,y,13;0,1i,1d,p;m,m,x,y;x,m,x,10;x,x,x,12;17,m,x,z;x,m,x,10;17,m,w,10;x,m,x,y;2f,2f,1g,q;2q,1t,1" +
    "g,u;m,m,10,w;m,m,x,t;1t,m,x,v;0,2f,1g,y;x,m,x,y;17,m,x,z;m,17,1g,x;b,17,x,12;m,17,1v,l;b,31,2e,d;0,dw,1s,f;m,m" +
    ",x,10;17,1i,1g,v;b,m,x,z;m,8g,1v,j;b,x,x,z;17,m,x,y;x,x,x,z;17,m,x,y;m,m,1g,x;b,m,x,y;b,m,1j,v;0,9o,1p,i;m,m,x" +
    ",11;b,m,1i,u;m,x,x,z;17,m,x,x;x,x,x,z;x,17,1g,t;b,m,x,x;m,x,1i,s;m,m,x,y;m,1t,1s,c;b,x,1j,p;x,m,x,v;x,m,x,y;x," +
    "x,x,y;m,m,1j,t;m,1t,x,y;0,48,1p,e;17,1t,1s,9;x,m,x,y;x,x,x,x;17,17,x,17;x,48,26,a;x,x,1u,b;m,m,z,1i;0,1i,1n,9;" +
    "m,m,1b,1g;x,m,1b,1g;b,m,z,1i;m,m,1b,1i;b,m,y,1h;0,4u,1u,a;b,x,1n,9;b,m,1b,1d;x,m,1b,1g;b,x,1m,d;m,m,1b,1g;b,m," +
    "z,1i;m,m,1b,1f;b,m,y,1h;m,m,1b,1d;x,m,1b,1c;x,m,1b,1e;b,m,y,1h;b,1i,1m,f;b,m,1b,1b;x,m,1b,19;0,5g,1u,j;m,x,1m," +
    "d;3x,m,10,1g;1t,m,10,1g;1t,m,10,1e;1t,m,10,1e;m,1t,1u,c;b,x,z,1b;m,2q,1n,i;b,m,10,1c;1t,48,1i,r;1i,1i,1m,q;1t," +
    "24,1m,r;x,m,z,1c;0,3m,1r,f;x,24,1u,h;m,55,1m,s;b,m,z,1c;x,m,y,1b;x,m,z,1c;x,31,1u,d;x,m,z,1c;1t,m,z,1b;0,24,1n" +
    ",r;x,m,y,19;m,x,z,1b;x,x,1n,n;b,m,y,17;m,x,z,1b;0,1i,1m,n;x,4j,1r,k;24,1i,z,19;b,x,1n,j;b,31,1u,e;17,24,z,1a;m" +
    ",31,1m,k;1t,2q,1r,e;0,7v,z,19;x,17,1u,b;4j,55,1r,k;3c,m,z,17;1t,17,z,16;1i,4u,z,17;b,24,1i,a;b,1i,1n,i;55,x,z," +
    "12;17,17,z,z;1t,2f,z,z;m,2q,1r,e;1t,x,10,14;x,m,z,12;x,2f,z,15;b,3m,1r,d;m,3x,1m,t;1t,x,z,12;17,24,z,13;2f,5g," +
    "z,12;x,aa,1n,l;4u,17,z,y;x,1i,1r,9;b,m,10,11;m,2f,z,z;3c,1i,z,z;x,1t,2b,9;x,31,z,y;17,1i,1n,h;17,g0,2d,m;b,3m," +
    "26,d;x,m,19,1k;b,48,2b,a;m,17,19,1h;x,17,1u,9;x,m,1a,1i;x,m,12,1b;17,m,1d,1g;b,m,12,1g;1i,m,12,1j;m,x,1m,i;m,m" +
    ",1e,1c;17,17,12,1m;1i,m,12,1l;0,m,1d,14;m,m,1e,11;m,x,12,1l;1i,x,12,1i;24,x,1e,10;m,17,12,1f;2q,m,1e,17;x,17,1" +
    "e,16;2f,1t,1e,15;b,m,13,17;17,m,12,1d;0,2q,1u,k;m,17,1e,14;x,m,12,1e;m,17,1e,13;x,m,12,1d;m,17,1e,17;0,48,2d,j" +
    ";m,x,12,1e;m,2f,1n,c;b,17,1e,14;1i,m,1e,13;b,m,12,1e;17,m,1e,10;b,x,12,1f;1i,m,12,1f;m,2f,2d,a;0,61,1u,a;m,m,1" +
    "e,t;b,m,12,1e;x,17,1n,e;m,m,12,1f;m,17,1q,b;x,m,12,1e;1i,m,12,1e;x,x,12,1d;1i,x,12,1d;b,1i,1n,b;17,m,12,1c;1i," +
    "m,12,1d;1i,m,12,1d;m,2q,1e,v;b,6c,1n,g;m,m,12,1e;1i,m,12,1c;m,m,1e,t;x,m,12,1d;1i,m,12,1c;x,17,12,1c;1i,17,12," +
    "1c;x,2f,1n,g;m,m,12,1b;17,17,1e,v;b,m,12,1b;17,2f,1e,w;b,m,12,1i;x,17,12,1h;1i,17,12,1f;1i,x,12,1d;b,x,1n,m;m," +
    "x,1e,d;m,m,12,19;x,x,1n,g;m,m,12,16;2f,x,1e,y;m,m,12,15;b,aa,2l,d;0,dl,1q,p;17,m,12,1b;0,2q,1u,d;b,5g,1i,r;17," +
    "m,12,1c;1i,m,12,1b;17,x,12,1b;3c,17,1e,z;x,m,12,19;m,6y,1e,14;x,m,12,19;0,24,1u,a;1i,m,12,1a;1i,m,12,1a;1i,m,1" +
    "2,19;1t,3m,1e,w;24,x,12,19;1i,m,12,19;1i,m,12,19;x,m,10,1c;0,1t,2n,o;x,m,1f,u;x,1t,1u,d;1i,m,15,1g;31,m,1a,u;0" +
    ",5g,1n,e;b,m,14,1d;1t,m,10,1d;m,m,13,1d;m,m,1d,14;17,m,1d,10;17,31,1u,g;1i,m,13,1b;4j,m,14,19;24,1i,1n,b;24,24" +
    ",1u,f;17,55,1q,j;3c,1t,1i,y;2f,x,1i,10;17,m,1i,w;m,x,1n,b;x,m,1d,v;0,x,1i,z;17,m,1i,y;17,x,1d,u;2f,m,10,1b;b,m" +
    ",1i,t;x,17,1i,y;1i,m,14,13;b,17,1i,x;2q,m,10,18;b,x,1i,o;b,m,15,15;1i,x,1n,b;b,m,10,18;b,17,1i,j;1t,17,1n,a;0," +
    "1t,1i,n;85,x,1i,d;x,m,10,19;17,m,10,17;0,17,1j,d;m,m,15,10;1t,31,1e,t;m,m,u,16;2q,1t,1e,q;17,m,w,1d;m,m,u,19;x" +
    ",x,1j,a;1t,m,w,1c;m,m,u,18;m,m,w,1d;b,17,1n,a;17,h8,26,u;m,7k,2p,c;x,x,1n,a;17,4j,1q,i;x,17,1i,n;24,m,15,11;0," +
    "1i,1i,k;17,3x,1n,f;17,2f,1i,j;2q,17,1q,b;b,24,1i,h;x,3c,1n,h;b,m,x,12;1t,9d,1q,l;55,55,26,j;1i,m,u,w;x,x,1j,a;" +
    "24,48,29,l;b,m,1b,12;0,jn,2l,o;2q,m,x,1e;m,m,1a,1g;b,m,x,1f;17,m,x,1c;x,m,x,1e;m,m,1a,1e;m,m,w,1b;0,3m,1v,b;x," +
    "m,19,1e;x,m,x,1b;x,x,19,19;b,m,w,19;x,m,19,17;x,m,x,18;m,m,y,1a;1i,m,x,15;x,x,x,16;1i,m,1a,t;1i,x,x,16;1i,m,1a" +
    ",11;m,m,x,15;17,17,x,1a;17,m,y,19;m,m,x,1a;m,1i,1s,d;b,m,x,1b;x,m,x,1a;m,m,y,1a;m,m,x,19;b,5r,1v,d;m,m,x,19;x," +
    "m,x,1a;x,1t,x,18;b,m,1a,12;x,m,1a,z;b,4u,1s,g;m,m,x,18;x,x,x,18;17,m,x,1a;x,1t,x,19;x,1t,1v,c;x,m,y,18;m,m,x,1" +
    "6;m,g0,1s,m;b,m,x,17;x,m,x,17;x,m,x,17;x,1t,x,18;1i,1t,1j,s;0,2f,1p,a;m,m,x,18;m,m,y,17;m,x,x,16;17,17,x,16;m," +
    "8r,1j,v;x,x,x,16;0,1t,1d,u;17,m,x,16;x,m,x,16;m,m,y,14;0,x,1d,p;m,m,x,16;x,m,x,17;m,m,y,16;m,1i,x,15;1t,m,x,16" +
    ";m,m,y,16;17,x,x,15;17,m,x,15;0,17,1d,q;x,x,x,15;17,x,x,15;2f,24,x,16;2f,17,x,15;1i,48,x,1a;4j,17,x,19;1i,m,x," +
    "16;0,2f,2b,i;x,1t,x,12;b,2f,1p,c;m,x,1g,p;17,m,x,12;x,m,x,13;x,m,x,11;m,m,y,11;0,1i,1v,b;b,x,1g,v;b,m,x,12;x,m" +
    ",x,12;x,1t,x,12;24,x,x,11;x,m,y,10;17,m,x,y;x,17,x,z;0,3m,1p,d;b,24,2b,d;17,17,x,10;1i,m,1i,y;0,1t,x,10;0,2q,1" +
    "v,d;m,x,1j,w;0,48,1s,h;1i,m,x,y;m,x,1g,m;b,1t,x,10;m,3x,2b,d;x,1t,1p,a;m,m,x,z;x,m,x,z;17,se,26,t;b,24,2p,c;b," +
    "17,1u,d;1t,m,1a,15;b,m,10,1d;m,m,1a,14;b,m,10,1b;b,m,1b,19;x,m,1b,18;x,m,1b,17;x,m,1b,15;b,m,z,1e;m,m,1b,16;x," +
    "m,1b,15;x,m,1b,17;x,m,1b,16;x,m,1b,17;x,m,1b,18;0,1i,1u,9;x,m,1b,1a;b,m,z,1e;0,4u,1r,h;m,m,1b,1b;x,6y,1b,1c;b," +
    "m,z,1f;2q,m,z,1d;m,5r,1u,i;17,m,z,1e;x,m,z,1e;1i,m,1b,1a;b,m,z,1e;m,17,1b,19;1t,m,1b,16;b,m,z,1a;m,m,1b,14;x,m" +
    ",10,19;0,m,1b,10;m,17,1m,p;b,m,1b,y;b,3m,1r,g;17,1t,1m,l;b,m,10,19;24,17,z,19;b,17,1m,h;17,m,z,19;x,m,z,19;x,2" +
    "4,1b,y;m,1i,z,18;1i,m,1c,z;x,m,1c,10;17,k8,1b,13;b,x,1m,c;m,m,z,18;x,m,z,19;x,m,z,17;x,m,z,17;x,m,z,18;m,x,1m," +
    "l;b,m,z,18;x,m,z,18;m,1i,1m,d;b,m,z,18;x,2f,z,19;2q,m,z,18;x,m,z,17;x,9o,z,19;m,17,1m,d;b,x,1u,9;4u,3x,1r,f;m," +
    "1i,1m,i;17,2f,1c,q;2f,m,z,14;x,3m,z,15;x,1t,1m,h;2q,17,1m,g;b,48,z,12;1t,x,1m,f;2q,m,z,17;0,1t,2a,p;x,x,z,19;b" +
    ",b6,1r,c;17,17,1n,f;0,31,2a,b;b,gx,z,1a;x,x,1m,r;24,1i,1m,r;1i,4j,2m,i;55,2f,1m,e;3m,17,2m,b;b,x,2a,a;b,17,1m," +
    "d;3c,3c,z,19;b,31,1r,g;3m,x,19,1l;0,cz,2p,n;m,2q,1q,i;1t,x,1a,1h;x,m,19,1e;m,17,1a,1f;3x,1i,1u,b;m,m,12,17;m,x" +
    ",1i,f;x,m,12,1a;0,m,19,16;x,m,12,1e;1i,17,12,1e;17,m,1e,1c;b,m,12,1f;m,5g,2p,g;b,17,12,1g;0,3c,1u,j;17,17,1e,1" +
    "9;b,1t,12,1g;24,m,12,1g;x,17,12,1e;x,31,1q,e;b,m,1e,z;b,17,12,1d;17,x,1e,10;b,17,12,1b;1i,17,12,1c;x,2f,1u,b;m" +
    ",17,12,1c;17,6n,1z,c;b,17,12,1c;0,3m,1n,a;17,17,1e,13;b,3m,12,1d;3x,17,12,1d;1i,17,12,1d;17,17,1e,15;0,24,1u,a" +
    ";b,17,12,1e;17,24,1e,12;b,m,12,1e;x,1t,12,1e;24,m,12,1e;0,x,1q,9;b,9d,1u,h;m,17,12,1e;1i,17,12,1e;17,3m,1q,f;b" +
    ",17,12,1d;1i,17,12,1e;1i,x,1f,l;0,3m,12,1e;b,av,1n,k;3m,2q,12,1e;2q,1i,1u,a;b,5r,12,1d;5r,x,13,1d;0,1i,1e,i;x," +
    "ak,12,1n;55,31,1n,m;55,31,2e,e;0,9z,2q,l;b,m,13,1c;m,mc,12,1c;x,31,1u,e;b,1t,1n,9;1t,7k,1q,h;4u,1i,1u,a;2f,x,1" +
    "n,a;17,8g,1n,m;x,17,1i,l;1i,17,1i,m;1i,3m,1i,f;6n,31,1u,c;x,4j,2j,n;x,x,1a,1e;3c,m,1a,1d;b,m,10,18;b,61,1n,d;m" +
    ",x,1a,1c;m,m,15,1d;17,m,15,1d;av,x,1i,h;4u,x,1j,j;x,av,1q,n;x,17,1j,g;1t,m,16,1i;17,m,16,1h;m,1t,1u,a;55,m,14," +
    "1c;x,x,1j,i;1i,1t,1n,e;1i,9o,1q,j;17,m,10,1b;2q,m,15,1a;m,x,1j,q;m,m,15,19;17,m,15,1b;m,m,19,17;0,17,1j,n;24,m" +
    ",19,17;1t,m,15,1d;3x,m,19,15;0,3x,1q,b;b,x,1i,j;1i,m,15,1a;1t,m,10,17;17,1t,1j,o;24,m,x,17;31,1i,1q,b;2f,x,1e," +
    "r;31,2f,1q,a;2q,2q,29,g;b,m,y,11;0,3c,1n,q;0,mn,2l,o;1i,m,1b,11;1i,17,1i,t;17,6y,1n,n;61,17,29,9;x,17,1i,l;0,a" +
    "k,1q,j;2f,x,1j,j;7k,x,16,18;24,24,2n,m;m,m,1a,1c;x,m,1a,1j;17,m,1a,1g;b,m,x,16;m,m,1a,1h;x,m,1a,1h;m,m,19,1g;m" +
    ",m,1a,1a;b,m,x,16;x,m,19,1e;m,m,1a,1d;b,31,1s,d;m,m,1a,1d;m,m,x,13;1i,m,y,14;b,m,19,16;m,m,1a,19;2f,m,19,16;1i" +
    ",m,1a,18;b,m,10,10;m,m,1a,19;x,m,x,t;m,m,10,14;1t,m,18,10;m,m,x,z;x,m,1a,12;24,m,x,14;0,m,1a,12;1t,m,1a,11;17," +
    "m,x,13;x,m,1d,17;b,m,w,14;b,31,1s,e;b,m,1d,14;17,m,x,14;m,m,y,15;1i,m,x,13;2f,m,1d,y;m,m,x,14;x,17,1d,n;b,m,w," +
    "13;2f,m,y,15;b,48,1s,n;17,m,x,11;x,m,x,14;m,1i,1d,s;b,m,x,14;17,m,x,13;m,m,1d,x;b,x,x,13;m,m,1d,v;b,3c,1s,h;b," +
    "m,x,10;0,17,1j,l;b,1t,1d,z;m,m,x,12;x,x,x,13;m,2q,1d,10;m,m,x,11;x,m,x,11;x,3x,1s,k;m,1i,1d,u;m,m,x,10;m,x,1j," +
    "p;m,1i,x,13;b,x,1d,n;1i,m,x,10;24,m,x,z;x,m,x,10;x,x,x,12;17,m,x,z;0,17,1j,d;24,1t,1j,b;5g,17,x,z;17,m,z,11;m," +
    "1i,x,12;0,2f,1j,c;1t,m,x,12;m,5r,2j,j;x,17,x,z;17,iq,1s,q;b,m,x,z;m,m,y,z;0,m,1k,t;m,m,1i,x;0,x,x,10;b,x,1v,a;" +
    "1i,1i,x,11;b,2q,1v,d;1t,m,x,y;x,x,x,z;b,m,1j,u;x,m,x,w;x,m,x,x;x,x,x,10;b,m,1i,w;m,m,1j,v;b,m,x,w;x,m,x,y;0,4j" +
    ",1v,b;m,m,y,y;m,m,x,v;x,m,x,w;x,x,x,y;17,m,x,x;x,1t,x,z;0,55,1p,d;24,m,x,w;x,2f,x,17;1i,17,1s,f;b,ut,26,q;x,m," +
    "y,1g;m,m,1b,1a;b,m,z,1j;m,m,1b,1b;x,m,1b,1b;b,m,z,1i;m,m,1b,1c;b,m,y,1h;m,m,1b,1a;b,m,z,1h;m,m,1b,1a;b,m,y,1g;" +
    "m,m,1b,1d;x,m,1b,19;b,m,y,1g;m,m,1b,19;b,m,z,1h;m,m,1b,19;x,m,1b,1b;2q,m,1b,17;x,m,1b,15;0,3m,1u,h;b,m,y,1f;48" +
    ",m,10,1g;1i,2q,1r,c;b,m,10,1g;1t,m,10,1g;1t,m,10,1f;m,85,1r,o;b,m,z,1d;x,24,1i,p;1i,2f,1m,s;x,m,z,1d;x,24,1i,g" +
    ";x,m,z,1b;m,1t,1m,j;17,1i,z,1b;1t,m,z,1b;0,17,1m,c;17,17,z,1b;b,1i,1m,k;b,85,1r,g;1t,1t,1m,g;1t,m,z,1a;x,24,1u" +
    ",e;0,2q,1m,t;2f,x,z,1a;x,17,1m,q;x,x,z,19;b,24,1u,b;x,3m,z,1b;b,x,1n,l;24,9d,1r,h;m,3c,1m,m;x,85,z,19;3x,x,1m," +
    "m;24,x,1m,c;1t,2q,1n,h;17,2q,z,18;31,48,z,16;2q,fe,1r,p;1t,m,z,11;1i,x,z,11;17,2f,z,y;2f,x,10,11;0,x,2n,b;x,17" +
    ",1m,g;0,8r,z,13;17,4j,1u,b;m,3x,1m,t;24,x,1i,h;4j,17,1m,i;m,6y,z,12;1t,2f,1r,d;x,24,1i,c;48,24,1r,9;b,17,1m,i;" +
    "0,6c,z,z;2q,3c,1n,e;1t,1t,1r,b;1i,31,22,c;b,x,10,1c;0,2f,2l,d;b,m,1a,1d;0,2q,1i,k;0,3c,1q,j;x,2q,19,1h;31,2f,2" +
    "l,b;24,m,19,1d;1i,4j,1u,e;17,x,1m,c;m,17,12,1k;1i,17,12,1k;1i,17,12,1l;1i,17,12,1k;1i,17,12,1j;1i,2q,12,1j;31," +
    "m,12,1d;x,17,12,1c;m,3x,1q,e;1i,m,12,18;x,17,12,1d;b,17,1u,a;17,17,12,1e;1i,17,12,1e;0,79,1u,l;1i,3m,12,1f;b,x" +
    ",1q,9;2q,x,1n,a;x,17,12,1f;1i,17,12,1e;1i,17,12,1e;1i,x,1f,e;0,17,12,1d;b,61,1u,e;17,17,12,1e;1i,17,12,1d;1i,1" +
    "7,12,1c;1i,m,12,1d;x,17,12,1d;1i,17,12,1c;1i,17,12,1d;1i,17,12,1c;1i,17,12,1c;b,92,1q,j;17,17,12,1c;1i,17,12,1" +
    "c;1i,m,12,1b;x,17,12,1b;24,m,12,1a;x,17,12,1b;1i,48,12,1h;4j,55,12,1h;5r,m,13,18;b,61,2d,t;b,1i,1e,v;m,17,12,1" +
    "8;1i,17,12,17;17,17,1e,x;b,17,12,17;0,2f,1n,h;17,48,1e,x;b,m,12,16;1i,m,12,16;17,24,2d,b;b,m,12,16;1i,m,12,15;" +
    "x,17,12,15;1i,17,12,15;1i,17,12,16;17,3x,2d,m;b,m,12,15;1i,m,12,16;1i,m,12,15;1i,m,12,14;x,17,12,14;1i,x,12,13" +
    ";x,4j,1z,e;b,3x,1u,e;x,6c,2d,9;1t,m,19,17;17,m,x,1i;55,24,1j,h;m,1t,2b,b;6c,1i,1q,b;3x,m,10,1a;2f,2f,1u,i;x,1i" +
    ",1j,e;m,m,u,14;m,17,1n,d;x,9z,1q,t;1i,17,1i,l;2f,1t,1i,r;2f,2f,1i,t;2f,m,u,15;b,1t,1i,u;1t,2q,1u,e;m,m,w,1b;0," +
    "x,1i,w;17,x,1i,v;b,5r,1q,f;17,x,1i,x;1t,m,w,19;17,m,w,19;b,48,1j,w;b,m,u,12;1t,m,w,1a;x,m,w,19;17,m,w,19;2f,m," +
    "w,19;x,17,1i,i;b,m,w,18;x,m,w,18;b,4j,1q,d;x,m,w,17;m,x,1i,9;m,m,w,18;m,m,u,14;2q,m,w,18;17,m,w,17;b,2f,1n,e;b" +
    ",m,v,17;3x,m,w,1e;m,m,v,1b;m,m,w,1d;3c,m,w,19;b,6n,1n,o;x,m,w,17;17,m,w,16;b,x,1a,e;b,2f,1x,j;0,31,2g,j;b,3c,2" +
    "l,a;17,m,w,14;17,m,w,12;x,6c,1q,k;b,m,w,14;m,m,v,11;1t,m,w,12;1i,m,v,y;m,m,w,15;m,x,v,14;0,8g,1u,g;b,2f,1x,9;b" +
    ",79,1n,i;24,m,w,13;17,m,w,13;m,m,v,y;0,1i,1i,i;x,x,v,10;17,m,v,x;m,m,w,12;m,m,v,w;b,x,1n,c;b,m,w,12;0,1t,1q,f;" +
    "17,m,w,12;0,x,1i,d;m,m,v,y;x,x,v,10;17,m,v,x;m,m,w,z;m,x,v,10;x,3c,1s,m;0,5r,2g,n;b,x,1a,1c;b,x,1v,c;x,m,1a,1m" +
    ";17,m,1a,1g;x,m,1a,1i;b,m,x,17;m,m,1a,1g;17,m,1a,1b;b,m,x,15;x,4u,1s,i;x,m,19,17;m,m,1a,1c;m,m,x,13;1i,m,1a,17" +
    ";0,2f,2g,9;x,m,1a,19;m,m,x,y;b,m,1a,1a;m,m,19,1a;m,17,1s,9;b,m,19,18;x,m,19,13;m,m,1a,1a;b,m,10,13;m,m,1a,1b;x" +
    ",m,x,w;0,m,1a,18;31,m,x,13;0,m,1a,13;x,m,x,14;17,m,x,12;24,m,w,15;x,m,x,11;x,m,x,13;0,55,1s,m;17,x,1j,k;2f,m,y" +
    ",15;1i,m,x,12;x,m,x,13;m,m,y,15;b,2f,1s,e;17,m,x,14;x,3x,1p,e;b,m,w,14;0,3c,1j,o;1t,m,x,13;m,m,y,15;0,31,1s,k;" +
    "1i,m,x,12;17,3c,1p,e;2q,m,x,12;0,48,1s,k;17,m,x,12;x,m,x,12;0,m,1e,u;x,x,x,13;b,m,1j,t;x,m,x,11;0,m,1e,z;x,m,x" +
    ",12;24,m,x,10;1i,m,y,13;m,m,1i,w;m,m,1j,t;17,x,x,12;x,1t,1s,a;b,m,x,z;1i,m,y,13;m,m,w,11;x,m,x,z;x,m,x,u;4j,m," +
    "y,y;b,3c,1p,b;b,x,x,w;17,m,x,w;x,m,x,x;x,1t,x,13;17,3m,1s,k;x,m,x,12;x,ce,1v,h;b,m,w,z;m,31,1p,d;b,m,x,y;m,x,1" +
    "g,10;b,m,x,10;m,m,y,11;m,m,1h,u;x,m,x,x;x,m,x,y;b,gm,1s,n;m,m,1g,y;b,m,x,z;m,1i,1g,x;b,m,x,10;x,m,x,z;17,m,x,x" +
    ";24,1i,x,z;1t,x,x,z;17,m,x,x;x,m,x,w;x,1t,x,y;b,m,1j,t;1t,1t,x,z;m,24,1p,b;1i,m,x,y;x,x,x,y;17,17,x,x;x,av,1u," +
    "j;4j,m,10,1j;x,m,10,1i;x,m,10,1i;x,m,10,1i;x,m,10,1h;x,m,10,1g;0,17,1r,d;b,m,1b,14;m,m,10,1g;b,m,1b,12;b,x,1r," +
    "d;b,m,10,1f;b,m,1b,12;m,m,10,1e;x,m,10,1e;b,m,1b,10;x,m,1b,y;17,17,1b,y;b,31,1r,d;17,1i,1b,y;24,m,1b,v;1t,8r,1" +
    "r,s;1t,1i,1b,10;x,m,y,1a;m,2f,1n,b;b,m,y,1c;0,m,1c,w;1t,m,y,1c;0,m,1b,t;b,7v,1u,q;x,24,1m,m;m,m,y,1d;1t,m,y,1e" +
    ";m,17,1m,d;m,92,1r,t;m,m,y,1e;m,cz,z,1g;4u,1t,1u,9;x,17,1n,f;24,17,1m,f;1t,92,1r,n;3m,dl,z,1d;b,1i,1m,j;24,x,1" +
    "m,9;24,1i,1m,h;1t,24,1m,s;6c,1i,1n,h;17,m,z,14;x,m,z,x;x,m,z,y;b,3c,1r,j;b,9d,1i,i;b,m,z,y;m,x,1b,g;b,m,z,y;x," +
    "m,z,y;x,m,z,x;0,x,1m,a;x,m,z,y;x,m,z,x;0,17,1n,k;1t,m,z,z;x,1i,z,z;1i,m,y,12;0,9z,1y,k;b,n9,2h,i;b,7k,z,16;m,3" +
    "x,1r,l;24,3x,1m,u;3m,92,1r,k;1i,79,z,14;3x,5r,1n,l;48,1t,z,11;24,48,z,12;2f,24,1y,a;2f,6y,2d,s;m,m,19,1l;b,x,1" +
    "q,a;m,17,19,1j;24,m,19,1g;m,x,1a,1d;m,1i,1u,9;b,m,19,1c;17,m,1a,1b;17,1i,1u,a;1i,x,1q,a;17,m,12,1b;x,17,12,1d;" +
    "1t,3m,1q,e;x,m,1e,16;b,24,12,1h;b,2q,1u,9;24,1t,12,1g;17,3m,2d,i;m,m,1e,13;b,24,12,1g;24,17,1e,16;b,17,12,1d;1" +
    "7,x,1e,16;b,m,12,1a;1i,17,12,1b;1i,17,12,1c;b,1i,1n,b;17,m,12,1c;1i,m,12,1c;m,3m,2d,d;b,17,12,1d;m,2q,1u,b;x,1" +
    "7,12,1e;1i,17,12,1d;1i,2q,12,1d;x,3c,2d,i;24,m,12,1d;x,1t,12,1d;24,m,12,1d;m,17,1e,p;0,2f,1n,f;b,17,12,1e;0,92" +
    ",1u,g;1i,17,12,1e;m,2q,1q,c;x,17,12,1e;1i,55,12,1e;1i,5g,1q,g;3x,2q,12,1d;31,55,12,1d;5r,x,13,1d;x,av,12,1m;aa" +
    ",2f,2l,g;b,x,1x,9;m,mn,12,1d;m,6n,1u,i;2f,55,2l,e;x,x,1n,b;m,5g,1q,h;6c,31,1u,9;3m,61,1i,m;b,2q,1q,f;7v,x,1v,g" +
    ";17,m,1a,1g;1i,x,1u,e;24,m,10,1a;m,m,13,18;b,m,1a,1a;1t,m,15,18;1i,m,1a,1b;17,m,19,1e;4j,m,19,1d;1i,2q,1q,d;b," +
    "m,16,1j;17,m,16,1f;2f,5g,1j,q;1t,aa,1q,s;b,m,14,1d;4j,m,16,1i;17,m,16,1g;m,31,1u,b;m,1t,1i,z;2q,24,1i,y;1i,17," +
    "1n,f;b,m,14,1c;m,x,1i,m;0,1t,1q,c;3x,m,14,1a;m,m,10,1c;17,x,1i,t;1i,m,15,19;17,m,15,1a;m,61,1q,c;1t,x,1i,k;1i," +
    "m,19,17;17,x,1i,l;1t,1i,1i,l;4j,m,15,1a;1t,m,10,16;2q,m,15,1b;48,x,1j,h;24,m,y,17;0,m,1e,v;17,m,1e,y;m,17,1u,9" +
    ";b,5r,1n,m;b,m,1e,x;2q,x,1i,h;b,24,1x,j;0,31,2g,f;b,m,y,11;2f,m,19,12;m,17,1i,s;1t,1i,1i,v;m,2f,1n,d;1t,x,1u,9" +
    ";b,17,1i,s;x,m,16,z;b,4j,1u,d;1i,m,10,14;0,1i,1j,l;2q,m,16,18;0,x,1j,l;17,m,16,19;x,1t,1u,c;b,m,16,1a;17,17,1j" +
    ",o;1t,m,17,17;3x,x,1q,g;x,3m,1s,i;0,61,2g,m;2q,m,1a,1h;b,m,x,1d;m,m,1a,1i;1i,m,19,1j;x,m,x,1e;m,m,1a,1d;b,m,x," +
    "1e;b,m,19,1e;x,m,x,1c;x,m,x,1d;m,m,1a,14;0,4u,2g,c;m,m,w,19;b,m,1a,14;1i,m,x,19;m,m,y,19;x,m,1a,z;m,m,x,15;1i," +
    "m,y,15;b,m,19,11;m,m,1a,12;m,m,x,13;0,61,1s,h;x,1i,x,16;24,m,x,15;x,m,x,17;x,m,x,19;m,m,y,19;m,m,x,18;x,m,x,1a" +
    ";17,m,x,18;0,3x,1s,g;m,m,1a,11;m,m,y,18;0,4u,1j,t;m,m,1a,12;0,x,x,19;x,m,1a,10;b,m,x,17;x,1i,x,19;17,55,1s,k;m" +
    ",m,x,19;m,m,y,18;b,2q,1j,o;b,m,x,18;b,jx,1p,f;m,m,x,19;m,m,y,19;m,m,x,17;0,x,1d,c;m,x,1j,j;b,m,x,18;x,48,1j,p;" +
    "m,m,y,17;m,m,x,17;x,m,x,18;x,m,x,17;m,m,y,16;m,m,x,16;x,m,x,18;x,x,x,18;x,2q,1d,u;b,m,x,17;x,m,x,16;x,m,x,17;x" +
    ",x,x,16;0,1i,1d,n;17,m,x,17;x,x,x,16;0,1t,1v,a;17,m,x,16;x,m,x,17;x,x,x,15;17,2f,x,16;2q,31,x,16;x,2f,1d,o;2f," +
    "m,x,16;m,1i,y,13;24,31,x,17;3c,m,x,18;x,61,x,1b;b,x,1g,f;4u,ce,1v,o;17,m,x,11;x,m,x,12;0,x,1g,u;b,1i,2e,a;m,m," +
    "x,11;0,m,1k,x;x,x,x,12;0,x,1p,9;17,m,x,13;0,9z,1s,c;m,m,y,11;0,m,1k,t;b,3m,2e,b;b,m,x,11;x,m,x,11;x,m,x,12;x,1" +
    "7,x,11;1i,2f,x,11;1t,x,1j,q;x,31,x,z;3c,5g,1s,m;m,m,x,10;x,x,x,z;17,m,x,z;m,3c,1p,c;b,2q,x,y;24,17,1g,a;1i,x,1" +
    "d,r;0,3c,1u,g;2f,1i,1n,d;b,m,1b,15;x,m,10,1j;b,m,1a,12;m,m,10,1i;x,m,10,1i;0,5g,1u,g;x,m,10,1i;0,3c,1r,g;x,m,1" +
    "0,1h;x,m,10,1f;x,m,10,1g;b,2f,1n,c;m,m,10,1f;x,m,10,1g;17,m,1b,10;m,m,10,1e;m,17,1b,12;1t,8r,1b,12;b,m,10,1d;x" +
    ",3c,1r,h;2f,1t,1u,d;3c,x,1u,9;b,m,z,1c;2q,x,1n,e;x,m,y,1f;b,aa,1r,t;m,1t,1m,m;1i,4j,1u,d;m,x,1m,e;1i,1i,1m,j;b" +
    ",1i,z,1f;1t,1i,z,1f;1t,2q,z,1f;31,5r,z,1e;b,b6,1r,o;b,2q,1n,l;3m,1i,1m,n;1t,1i,z,1c;b,17,1m,l;1i,3c,z,1c;m,x,1" +
    "n,f;24,1i,1m,n;x,av,z,1c;x,3m,1m,s;3x,1i,1m,n;31,1t,1m,h;0,3x,1r,d;2q,17,1m,c;m,m,z,10;17,9d,1i,k;b,x,z,11;17," +
    "1i,z,11;b,1t,1r,d;b,17,1m,f;17,m,z,z;x,1i,z,y;1t,m,z,y;0,3c,1n,n;x,m,z,y;x,1i,z,y;1i,x,1z,b;0,31,1r,e;b,55,z,1" +
    "5;2q,1i,1m,i;24,1i,1m,j;m,cp,z,14;24,4u,1r,h;2q,1t,1n,f;3c,17,1m,o;3c,2q,1m,f;1i,24,1u,b;0,55,z,12;2q,2f,1r,d;" +
    "24,x,1i,f;b,48,2d,s;b,m,10,1c;0,2f,19,1h;3x,x,1m,d;m,m,19,1e;31,24,2d,a;x,x,1m,i;2q,x,12,1k;17,48,12,1l;1i,48," +
    "2d,l;31,17,12,1j;1i,m,1d,12;0,24,12,1h;m,x,1q,b;1t,17,12,1d;24,m,12,18;x,17,1e,x;m,m,12,1d;x,17,12,1f;1i,3m,12" +
    ",1f;17,1i,1z,9;m,4u,2d,f;1t,17,1e,r;x,m,12,1f;0,1t,1u,b;x,17,12,1e;x,17,1n,a;m,17,12,1e;1i,17,12,1d;17,24,1i,s" +
    ";b,17,12,1d;1i,17,12,1c;17,1i,1n,d;b,m,12,1d;1i,m,12,1d;b,48,1u,a;m,17,12,1d;1i,17,12,1e;1i,17,12,1c;1i,17,12," +
    "1c;17,x,1f,p;b,17,12,1c;1i,17,12,1b;1i,17,12,1b;1i,17,12,1b;17,1i,1u,b;b,m,12,1c;x,17,12,1b;b,8g,1q,e;17,17,12" +
    ",1b;1i,17,12,1c;1i,85,12,1i;m,1t,1i,f;7v,17,12,1f;1i,m,12,1b;x,55,2l,a;b,17,1e,o;b,17,12,19;b,31,1u,b;x,17,1e," +
    "s;b,m,12,17;17,9d,1e,x;b,x,12,17;1i,m,12,17;0,1i,1n,a;1i,m,12,17;m,24,2l,c;x,m,12,16;x,17,12,15;24,m,12,16;x,x" +
    ",12,16;x,17,1e,f;0,31,1u,b;m,17,12,15;1i,m,12,15;1i,m,12,14;1i,17,12,14;1i,m,12,14;x,17,12,15;1i,17,12,1a;1t,3" +
    "c,1u,g;m,m,1a,1h;3m,m,10,18;0,m,1d,19;3c,m,10,1b;m,m,14,1a;b,m,1a,1b;17,m,1a,1d;m,m,15,1g;3x,m,19,1e;31,m,16,1" +
    "f;m,x,1i,h;2f,x,16,1h;3m,x,1u,9;17,17,1q,b;x,17,1n,b;b,1t,1i,t;x,9o,1q,k;1i,x,1i,r;24,m,16,1e;17,m,16,1d;1t,m," +
    "10,19;b,x,1u,a;0,17,1j,t;1i,4j,1u,f;x,x,1j,k;x,x,1i,l;x,m,10,1b;m,m,14,1a;m,m,10,1a;x,5g,1q,d;m,m,15,1a;b,17,1" +
    "j,o;x,m,15,1a;1t,17,1j,l;3c,x,1i,p;1t,m,15,1a;m,x,1i,n;3x,m,15,1b;m,17,1j,c;2q,m,15,15;0,x,1j,9;5r,m,16,1c;1i," +
    "x,1e,u;17,x,1e,r;31,m,15,19;1i,if,26,q;b,m,y,12;m,1t,1n,c;1i,17,1q,9;x,17,1i,k;24,1i,1i,g;1i,55,1q,j;b,m,10,16" +
    ";17,m,x,14;b,x,1j,c;1t,m,10,15;24,m,13,13;m,1t,1i,j;17,m,16,18;17,m,16,18;1t,m,17,16;17,m,17,18;x,3m,1n,g;x,3x" +
    ",26,h;b,m,x,11;x,m,16,13;x,x,1j,p;17,48,29,f;0,lr,2l,l;b,m,1a,16;1t,17,1v,i;m,m,x,1d;m,m,1a,1i;b,17,x,1e;17,m," +
    "19,1i;x,m,x,1d;m,m,1a,1e;b,m,x,1e;b,m,19,1e;x,m,19,1c;x,m,x,1b;m,m,1a,15;b,m,x,1c;m,m,1a,17;m,m,19,14;1i,m,y,1" +
    "a;x,m,1a,w;17,2q,1s,d;b,m,x,15;1i,m,1a,11;1i,x,x,16;x,17,19,12;x,x,x,18;17,m,x,17;m,1i,19,10;b,m,x,19;x,1t,x,1" +
    "a;1t,6y,1p,j;b,31,1s,n;m,m,y,1a;m,m,x,18;x,m,x,1b;0,m,1a,13;b,x,1j,o;m,m,x,19;x,x,x,1a;b,m,1a,12;x,m,x,18;m,31" +
    ",1s,j;b,x,x,1a;x,92,1j,s;b,1i,x,19;1t,x,x,19;17,m,x,18;0,c3,1p,h;b,3m,1s,f;m,x,x,17;17,1i,x,18;1t,m,x,18;m,m,y" +
    ",19;x,m,y,15;m,x,1j,l;0,1i,x,17;x,2f,1d,z;x,x,x,18;17,m,x,17;m,m,y,16;m,m,x,15;x,m,x,15;0,9o,1s,f;x,m,x,17;m,m" +
    ",y,17;17,m,1i,w;0,x,x,15;m,m,1j,u;m,m,x,16;m,m,y,15;0,m,1j,u;17,x,x,15;17,x,x,16;1t,17,x,15;24,x,x,15;17,x,x,1" +
    "5;1i,m,y,13;m,2q,x,15;31,5g,x,19;5r,17,x,1a;17,2q,2b,t;b,17,1l,k;b,m,y,14;m,1i,x,12;0,9o,1p,g;1t,x,x,11;m,m,1i" +
    ",u;m,1i,x,12;0,hi,1s,k;x,m,1j,v;x,3x,x,11;b,2f,2b,k;b,1t,1v,b;3m,x,x,11;17,1i,x,10;1t,m,x,10;m,m,y,10;x,m,y,x;" +
    "0,3m,2b,e;m,m,x,z;x,m,x,z;0,79,1p,h;m,m,y,10;m,2f,x,z;2f,m,y,y;m,1i,x,z;x,31,2b,a;x,m,x,y;17,sz,26,u;m,x,1u,e;" +
    "x,17,1r,b;x,m,1a,12;0,m,1i,z;b,m,10,1e;m,m,1a,11;0,x,1p,9;b,m,10,1e;b,m,1b,17;m,m,10,1g;b,m,1b,17;x,m,1b,18;x," +
    "m,1b,15;x,m,1b,17;m,1t,1u,9;b,m,1b,16;x,m,1b,19;x,m,1b,1a;b,4j,1r,l;m,m,1b,1b;b,m,z,1h;m,m,1b,1c;x,1i,1b,1c;17" +
    ",m,z,1g;m,55,1b,1e;b,m,z,1i;2q,m,z,1g;1t,m,z,1g;m,m,1b,1a;b,m,z,1d;m,2f,1b,18;b,m,z,1d;x,m,z,1e;x,m,z,1d;m,m,1" +
    "b,1b;b,2f,1r,f;m,1i,1b,19;b,m,z,19;1i,m,1b,17;0,5r,1m,o;x,m,1b,13;b,79,1u,f;m,m,10,19;0,m,1b,11;x,m,1b,y;x,m,1" +
    "0,19;0,m,1b,x;0,2q,1r,a;m,x,z,18;x,17,1c,s;b,m,10,19;x,m,1b,v;x,x,1b,u;m,m,z,19;0,av,1r,i;1i,m,1b,w;b,m,z,19;m" +
    ",m,1c,u;x,m,1c,x;b,24,1u,f;b,lg,1b,17;3c,x,z,17;1t,x,z,18;m,1i,1u,c;17,3c,z,19;3m,2f,z,19;2q,1i,z,19;m,1t,1m,j" +
    ";17,5r,z,19;17,17,1m,9;b,24,1r,9;4j,m,z,18;b,1i,1c,t;m,5g,z,18;2f,m,1c,t;1t,4j,1n,i;1i,3m,z,12;0,61,1r,n;3x,1i" +
    ",z,14;x,5r,2a,i;b,e7,2m,j;m,1i,z,18;1t,1t,1m,q;0,7v,z,1a;2f,1i,1m,r;1i,2f,1n,i;0,4u,1r,e;48,1i,z,1a;1t,48,z,1a" +
    ";4j,2f,1i,p;0,61,z,1b;2f,3c,1r,d;b,17,1i,f;3x,x,19,1l;0,24,2d,d;0,2q,1u,c;b,mc,2p,n;x,m,19,1j;1i,m,19,1h;17,m," +
    "1a,1d;2q,17,1i,f;1t,m,19,16;2f,m,1e,1c;b,17,1u,b;b,m,12,1d;m,m,1e,1f;b,m,12,1e;x,24,2d,a;b,m,1e,1b;0,48,1u,g;b" +
    ",m,12,1g;x,x,1e,17;m,m,12,1g;x,17,12,1g;1i,17,12,1f;1i,17,12,1e;1i,17,12,1c;m,m,1f,v;x,17,12,1a;1i,m,12,1c;x,2" +
    "f,1q,a;m,x,12,1c;1i,17,12,1d;m,17,1n,a;x,m,12,1d;m,m,1f,u;b,x,1n,c;0,17,12,1e;1i,17,12,1e;1i,17,12,1e;17,17,1e" +
    ",16;b,17,12,1d;0,17,1n,g;17,3m,1e,15;b,17,12,1d;1i,m,12,1d;x,17,12,1d;1i,17,12,1f;0,5g,1q,g;1i,2q,12,1e;24,2q," +
    "1u,a;x,6n,12,1e;x,x,1i,a;4j,2q,1q,a;1i,2q,12,1d;31,48,12,1e;17,8g,1q,h;3c,17,12,1d;17,x,13,1c;x,av,12,1l;aa,1t" +
    ",2e,c;0,79,2q,i;b,4j,1q,f;m,61,1u,k;0,mc,12,1d;55,2q,1n,m;2f,92,1q,q;3x,6y,1u,g;8g,48,1q,d;3x,m,1a,1h;b,1t,1u," +
    "c;1t,24,2j,d;x,1i,1q,c;b,m,1a,1b;b,m,10,18;x,x,1a,1a;17,1t,1n,9;b,5r,1u,f;1i,m,14,1a;b,m,1a,1c;m,24,1q,b;55,m," +
    "19,1c;m,m,16,1j;b,2q,1u,f;x,m,16,1i;3x,17,1i,j;0,2q,1q,9;m,m,16,1g;31,24,1j,j;x,m,19,1e;1t,m,16,1k;m,5r,1u,j;m" +
    ",m,16,1g;3m,1i,1i,s;m,m,16,17;1i,m,14,1b;m,x,1i,r;24,x,1n,e;17,17,1i,t;0,2f,1n,j;17,m,10,1b;m,1t,1i,s;24,m,15," +
    "1a;17,m,15,19;17,m,15,1b;2q,m,19,15;4u,m,19,13;x,1t,1u,e;1t,m,15,1a;1t,m,10,17;1i,x,1n,c;6y,m,15,19;24,31,1q,c" +
    ";x,x,1e,p;1i,m,14,16;17,m,15,17;b,31,29,i;b,m,y,12;0,kj,2l,p;x,x,1n,a;m,3c,1q,k;1i,17,1i,w;1i,17,1n,f;b,1t,1i," +
    "o;17,1t,1n,f;x,m,10,16;m,cp,1q,n;x,17,1i,n;1t,m,10,15;m,x,1i,j;24,m,15,15;17,m,16,16;0,61,1u,g;17,x,16,17;1t,m" +
    ",18,15;3c,m,x,12;m,m,16,19;17,x,1n,d;2f,m,y,1c;0,m,1a,1c;m,17,1l,b;x,m,x,1c;m,m,1a,1f;b,x,x,1e;0,1t,1l,d;17,m," +
    "19,1h;m,m,1a,1g;b,m,x,1d;m,2f,1v,b;b,17,x,1e;m,m,1a,1g;m,m,19,1g;x,m,x,1c;m,m,1a,1a;m,m,w,1a;0,m,19,1a;x,m,x,1" +
    "9;x,m,x,19;m,m,1a,y;b,m,x,1a;24,17,x,17;17,24,1s,b;b,m,1a,x;m,m,x,13;x,m,x,16;17,x,19,11;x,m,x,14;x,m,x,17;0,2" +
    "q,1s,9;x,m,x,18;17,x,x,18;17,m,19,y;m,m,x,1a;x,x,1s,b;b,m,x,17;b,3c,1j,q;x,m,x,15;m,m,1a,13;m,m,y,18;m,1i,x,1a" +
    ";x,m,1a,x;0,da,1j,u;m,m,y,19;x,m,y,18;m,m,x,18;x,m,x,19;b,1i,1d,h;x,1i,x,17;1i,bh,1s,k;b,m,x,17;x,24,1p,e;b,m," +
    "x,17;x,m,x,18;x,m,x,18;m,m,y,17;m,m,x,16;x,m,x,17;m,m,y,18;b,4j,1p,d;x,1t,x,17;0,4j,1d,v;2f,m,x,15;x,m,x,16;x," +
    "m,x,16;x,1t,x,17;b,1i,1d,e;m,3m,1j,e;x,24,1s,e;b,x,x,15;1i,m,y,15;m,2f,x,16;1t,2f,1s,f;m,m,y,14;0,x,1d,o;m,x,x" +
    ",15;m,1t,1d,o;17,1t,x,15;1t,m,y,13;17,x,x,12;17,av,x,1b;1i,1i,1s,a;5g,17,1j,g;2q,4j,2j,n;17,5g,1s,i;b,1i,x,15;" +
    "1i,m,1i,v;b,x,x,11;0,17,1p,c;17,m,x,12;m,m,y,10;0,48,1p,b;0,6y,1v,e;m,m,x,10;x,m,x,11;x,1t,x,12;24,1i,x,10;1i," +
    "1t,1g,t;b,m,x,10;x,1t,x,10;1t,m,y,z;m,1i,x,z;1t,m,x,z;x,2q,x,10;b,3x,1p,d;2f,m,y,x;m,m,x,y;x,m,x,x;m,m,y,x;m,r" +
    "h,26,u;b,1i,2p,b;24,m,1a,15;b,m,10,1c;m,m,1a,13;b,m,10,1c;m,m,1a,13;b,m,10,1d;17,m,1b,15;x,m,1b,15;0,24,1r,e;x" +
    ",m,1b,16;x,m,1b,16;x,m,1b,16;x,m,1b,17;x,1i,1b,19;1i,3x,1u,i;b,m,1b,19;x,48,1b,1d;17,m,z,1f;x,31,1r,g;2f,m,1b," +
    "1b;b,m,z,1f;m,m,1b,1c;x,1i,1b,19;b,m,z,1e;17,3m,1u,h;b,48,1b,19;17,m,z,1d;1i,x,z,1a;1t,m,10,1b;0,m,1b,12;0,4j," +
    "1r,l;m,4u,1m,o;b,m,10,1b;0,m,1b,11;x,m,1b,12;x,m,1b,12;x,m,10,1a;0,m,1b,13;x,m,1b,12;x,m,10,17;0,24,1b,13;x,2f" +
    ",26,9;x,m,10,19;x,m,10,19;1i,x,1b,12;b,m,10,17;x,17,1b,11;m,m,z,19;m,4j,1r,j;b,79,1b,11;x,1i,z,19;1t,m,z,18;x," +
    "1i,z,18;1i,2f,1m,c;b,x,z,18;b,1i,1u,9;17,31,1r,e;b,x,z,16;17,1t,1m,j;m,1i,z,18;1t,1i,z,1a;0,24,1m,o;x,5g,1r,n;" +
    "x,79,z,19;m,31,1m,n;5r,1i,1r,c;17,31,z,17;0,8g,1n,p;3c,6y,z,16;b,m,1c,u;m,fp,1r,k;5g,x,1m,b;m,m,10,13;m,m,z,12" +
    ";x,m,z,16;0,1t,2n,j;x,jn,z,1a;24,17,1m,m;m,m,1c,u;17,1i,1m,o;1i,m,1c,v;1t,m,1c,x;6c,17,1r,9;2q,x,1m,e;3m,2q,z," +
    "1a;2q,2q,22,d;b,2f,26,b;0,8r,2l,e;x,m,19,1j;x,17,19,1i;0,3c,1u,9;1t,m,1a,1h;x,m,12,1c;17,m,1d,1g;b,m,12,1f;x,8" +
    "5,1u,f;m,m,1e,1c;x,m,1d,17;m,m,12,1k;x,x,12,1k;1i,m,12,1l;1i,m,12,1j;0,m,1d,12;17,x,12,1h;b,m,1d,12;m,m,1e,13;" +
    "m,x,12,1e;m,31,1u,c;b,m,1e,13;b,x,12,1e;17,m,1e,14;17,x,1e,15;17,17,1e,16;1i,17,1e,15;x,m,12,16;m,17,1e,17;x,m" +
    ",12,1c;m,17,1e,15;x,m,12,1f;m,17,1e,14;x,m,12,1f;m,m,1e,12;b,4j,1u,i;m,m,12,1e;m,m,1e,11;0,31,1z,a;x,1i,1q,c;m" +
    ",m,1e,w;m,m,12,1f;x,17,1e,v;b,m,12,1e;1i,m,12,1e;17,17,1e,u;0,1i,1u,c;b,m,12,1e;17,3m,1e,y;b,m,12,1f;1i,m,12,1" +
    "e;17,3m,1u,b;b,m,12,1f;m,17,1e,y;1t,17,12,1e;1i,x,12,1d;17,m,1e,v;b,m,12,1e;m,17,1e,v;x,m,12,1d;1i,m,12,1d;1i," +
    "m,12,1c;0,1t,1n,c;m,3c,1e,t;x,m,12,1d;17,x,12,1c;17,x,12,1b;1i,x,12,1c;17,17,1e,t;b,m,12,1d;17,6c,1e,14;b,m,12" +
    ",1b;17,x,12,1k;1t,m,12,1i;x,17,12,1f;0,24,1n,d;1i,x,12,1d;1i,m,12,19;1i,m,12,15;17,x,1e,t;b,m,12,13;x,x,1e,x;m" +
    ",m,12,15;b,6n,2d,t;x,17,1i,p;b,m,12,1b;b,4j,1q,f;x,17,1i,o;b,m,12,19;1i,m,12,1a;b,3x,1i,p;x,x,12,1a;1i,m,12,19" +
    ";x,85,1q,h;b,m,12,19;1i,m,12,1b;1i,m,12,1a;m,8r,1e,u;x,m,12,19;1i,m,12,18;1i,m,12,19;1i,m,12,19;x,3m,2d,f;b,m," +
    "12,17;1i,x,12,17;17,m,12,18;1i,m,12,1a;x,x,x,1b;0,x,1z,b;b,m,1a,w;0,3x,2d,d;b,31,1u,e;17,24,2i,b;24,m,x,1i;17," +
    "x,1j,i;17,31,1j,l;4u,x,1j,e;m,1t,2b,9;2f,m,10,1d;b,48,1n,d;b,m,13,1a;m,m,10,1c;3c,m,10,1b;17,m,10,1c;x,x,1i,d;" +
    "1t,x,1i,l;x,x,1j,j;17,17,1j,q;b,m,u,18;m,7k,1q,e;17,24,1i,u;2f,1t,1i,p;b,m,u,15;24,17,1i,q;1t,24,1u,b;m,m,u,15" +
    ";2q,m,w,1a;0,1t,1j,u;b,3m,1q,f;1i,m,u,13;0,3m,1u,j;3c,48,1j,t;1t,m,w,1a;17,x,1b,m;x,m,w,19;17,m,w,18;b,1i,1i,r" +
    ";x,m,w,18;m,m,v,13;m,m,w,19;m,17,1i,g;1i,m,w,18;x,1i,1i,b;b,m,w,17;17,m,w,18;b,17,1q,a;x,m,w,17;x,m,w,17;17,m," +
    "w,17;m,m,v,11;m,m,w,17;m,m,v,18;m,m,w,1d;m,m,v,1c;1t,17,1i,g;x,m,w,1e;17,m,w,1d;17,x,1j,f;x,m,w,1b;m,17,1u,9;0" +
    ",24,1j,h;m,m,w,1a;17,m,w,17;b,4j,1n,n;17,1i,1i,d;b,24,2l,e;0,31,1x,g;0,48,2g,e;2f,ht,1q,p;b,m,w,13;m,m,v,11;0," +
    "x,1i,h;m,m,w,14;m,m,v,12;m,m,w,14;0,1i,1i,g;m,m,v,13;1i,m,w,13;m,m,v,x;b,1i,1j,n;b,m,w,14;m,m,v,z;m,m,w,13;m,m" +
    ",v,12;b,x,1j,k;17,m,w,12;m,m,v,y;m,m,w,13;m,m,v,z;b,17,1i,k;b,m,w,12;m,m,v,z;x,m,v,10;0,17,1i,l;m,m,w,11;m,m,v" +
    ",w;m,m,w,11;m,m,v,x;0,1t,1j,h;m,m,w,12;3x,x,v,x;m,x,1q,l;b,48,2g,j;m,m,1a,1b;b,m,w,15;m,m,1a,1l;1i,m,x,18;0,m," +
    "19,1j;m,m,1a,1h;x,m,1a,1i;17,m,1a,1b;b,m,x,19;m,79,1s,e;b,m,19,1e;b,2q,1v,c;b,m,1a,1e;x,m,1a,1e;m,m,x,16;x,m,1" +
    "9,1a;x,m,19,14;m,m,1a,16;0,2q,2g,b;24,m,10,13;b,m,19,15;m,m,1a,16;x,m,1a,18;b,m,10,10;b,3c,1v,f;b,m,1a,1a;24,m" +
    ",1a,1a;17,m,18,10;m,m,x,10;b,m,18,11;m,m,x,13;24,m,x,14;17,m,w,16;0,x,1v,a;b,8g,1s,p;m,m,x,14;b,3x,1v,h;m,m,x," +
    "15;x,m,1d,16;b,m,w,14;x,m,x,11;x,m,x,14;m,m,y,16;b,m,1b,15;m,m,1e,16;b,1i,1v,9;b,m,x,12;x,m,x,14;0,m,1d,14;x,m" +
    ",1d,13;17,m,x,13;x,6c,1v,f;b,m,w,14;m,1i,1s,a;b,m,x,11;x,2f,1j,o;m,m,y,17;1i,m,x,12;x,m,x,14;b,17,1j,p;b,m,y,1" +
    "3;m,48,1d,w;1t,m,x,13;m,m,y,13;1i,m,x,13;m,x,1j,q;0,7v,1d,11;b,x,x,13;17,m,x,11;m,x,1j,q;b,m,x,11;x,m,x,13;0,m" +
    ",1j,t;17,m,x,11;b,m,1j,u;24,x,1j,q;m,m,x,z;x,x,x,13;17,m,x,10;x,m,x,10;x,m,x,12;17,m,x,z;x,x,x,u;55,x,x,v;17,m" +
    ",x,w;b,x,1s,9;m,m,x,w;x,1t,x,12;1i,17,1p,9;0,n9,1s,o;m,m,x,11;m,17,1g,h;b,17,1v,g;m,m,x,z;17,x,1g,t;b,m,x,z;m," +
    "8r,1v,j;b,x,x,11;b,m,1d,t;0,m,1i,x;x,m,x,10;x,1t,x,z;24,m,x,y;x,x,x,y;17,m,x,x;x,m,x,y;17,m,x,y;x,m,x,x;17,m,x" +
    ",y;x,m,x,x;m,2q,1p,9;b,m,x,x;m,m,y,z;m,1i,x,y;1t,m,x,x;x,x,x,z;17,m,x,v;b,24,1p,e;m,m,x,w;x,x,x,z;2q,92,1u,k;2" +
    "q,m,10,1i;x,m,10,1i;b,m,1b,17;m,m,10,1i;b,m,1b,16;m,m,10,1i;b,m,1b,14;m,m,10,1h;b,m,1b,16;b,24,2d,a;b,m,10,1i;" +
    "b,m,1b,14;m,m,10,1h;b,m,1b,14";

  const NOTES = [];
  {
    let t = 0;
    for (const rec of DATA.split(';')) {
      const c = rec.split(',');
      t += parseInt(c[0], 36) / 1000;
      NOTES.push({ t, d: parseInt(c[1], 36) / 1000, n: parseInt(c[2], 36), v: parseInt(c[3], 36) });
    }
  }
  const TOTAL = NOTES.length ? NOTES[NOTES.length - 1].t + NOTES[NOTES.length - 1].d : 1;

  // ---------- voices ----------

  function noise(t, dur, peak, { type = 'highpass', freq = 6500, q = 0.7 } = {}) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = type; filt.frequency.setValueAtTime(freq, t); filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g).connect(master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.02);
  }

  // additive piano: sine partials with pitch-scaled decay plus a hammer
  // tick. Low notes ring long, high notes stay dry — like a real upright.
  function piano(t, freq, dur, vel) {
    // the source performance is played softly (velocities 9..59)
    const v = Math.pow(vel / 59, 1.15);
    const peak = 0.05 + 0.14 * v;
    const noteLen = Math.max(dur, 0.045);
    const ring = Math.min(1.6, Math.max(0.28, 1.15 * Math.sqrt(150 / freq))) * (0.8 + 0.4 * v);
    const end = t + Math.max(noteLen * 0.7, ring);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    g.connect(master);
    for (const [mul, amp] of [[1, 1], [2, 0.36], [3, 0.15], [4, 0.055]]) {
      const f = freq * mul;
      if (f > 7200) continue;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      const og = ctx.createGain();
      const dec = Math.max(noteLen * 0.7, ring / (1 + 0.85 * (mul - 1)));
      og.gain.setValueAtTime(amp, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(og).connect(g);
      o.start(t); o.stop(t + dec + 0.05);
    }
    // felt hammer strike
    noise(t, 0.018, peak * 0.045, { type: 'bandpass', freq: Math.min(5600, 900 + freq * 2.5), q: 0.9 });
  }

  // Web Audio state can start suspended (autoplay policy) or be interrupted by
  // the headset browser when the XR session opens; keep nudging it back to
  // "running" and never schedule notes while it is not running.
  function kick() {
    if (!ctx || ctx.state === 'running') return;
    try {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    } catch { /* ignore */ }
  }

  function pump() {
    if (!running || !ctx || ctx.state !== 'running') return;
    // if the audio clock jumped ahead (e.g. after an interruption), keep our
    // place in the piece but re-anchor the loop start just ahead of "now"
    if (i < NOTES.length && base + NOTES[i].t < ctx.currentTime - 0.3) {
      base = ctx.currentTime + 0.06 - NOTES[i].t;
    }
    const horizon = ctx.currentTime + 1.2;
    while (true) {
      if (i >= NOTES.length) {
        i = 0;
        base += TOTAL; // seamless loop: next pass starts right where we ended
      }
      const ev = NOTES[i];
      const t = base + ev.t;
      if (t > horizon) break;
      piano(t, midi(ev.n), ev.d, ev.v);
      i++;
    }
  }

  function start() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC({ latencyHint: 'interactive' });
      }
    } catch { return; }
    kick();
    if (!running) {
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.35;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -15; comp.knee.value = 16; comp.ratio.value = 2.6; comp.attack.value = 0.008; comp.release.value = 0.22;
      master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.linearRampToValueAtTime(1.0, ctx.currentTime + 1.2);
      master.connect(lp).connect(comp).connect(ctx.destination);
      running = true;
      i = 0;
      base = ctx.currentTime + 0.3;
      if (ctx.addEventListener) {
        ctx.addEventListener('statechange', () => { if (running) { kick(); pump(); } });
      }
      timer = setInterval(() => { kick(); pump(); }, 200);
      resumeTimer = setInterval(() => { kick(); pump(); }, 600);
    }
    pump();
  }

  function resume() {
    if (!running) return;
    kick();
    pump();
  }

  function stop() {
    if (!running) return;
    running = false;
    clearInterval(timer); timer = null;
    clearInterval(resumeTimer); resumeTimer = null;
    if (ctx && master) {
      const m = master;
      try {
        m.gain.cancelScheduledValues(ctx.currentTime);
        m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
        m.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      } catch { /* ignore */ }
      setTimeout(() => { try { m.disconnect(); } catch { /* ignore */ } }, 900);
      master = null;
    }
  }

  return { start, stop, resume };
}
