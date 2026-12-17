import{dl as R,r,da as S,aD as _,Z as z,C as d,af as F,V as w,e as V,dO as I,aA as j}from"./index-DyPSiErh.js";function c(){return c=Object.assign?Object.assign.bind():function(e){for(var t=1;t<arguments.length;t++){var i=arguments[t];for(var a in i)({}).hasOwnProperty.call(i,a)&&(e[a]=i[a])}return e},c.apply(null,arguments)}const k=()=>parseInt(R.replace(/\D+/g,"")),T=k();class $ extends j{constructor(){super({uniforms:{time:{value:0},pixelRatio:{value:1}},vertexShader:`
        uniform float pixelRatio;
        uniform float time;
        attribute float size;  
        attribute float speed;  
        attribute float opacity;
        attribute vec3 noise;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vOpacity;

        void main() {
          vec4 modelPosition = modelMatrix * vec4(position, 1.0);
          modelPosition.y += sin(time * speed + modelPosition.x * noise.x * 100.0) * 0.2;
          modelPosition.z += cos(time * speed + modelPosition.x * noise.y * 100.0) * 0.2;
          modelPosition.x += cos(time * speed + modelPosition.x * noise.z * 100.0) * 0.2;
          vec4 viewPosition = viewMatrix * modelPosition;
          vec4 projectionPostion = projectionMatrix * viewPosition;
          gl_Position = projectionPostion;
          gl_PointSize = size * 25. * pixelRatio;
          gl_PointSize *= (1.0 / - viewPosition.z);
          vColor = color;
          vOpacity = opacity;
        }
      `,fragmentShader:`
        varying vec3 vColor;
        varying float vOpacity;
        void main() {
          float distanceToCenter = distance(gl_PointCoord, vec2(0.5));
          float strength = 0.05 / distanceToCenter - 0.1;
          gl_FragColor = vec4(vColor, strength * vOpacity);
          #include <tonemapping_fragment>
          #include <${T>=154?"colorspace_fragment":"encodings_fragment"}>
        }
      `})}get time(){return this.uniforms.time.value}set time(t){this.uniforms.time.value=t}get pixelRatio(){return this.uniforms.pixelRatio.value}set pixelRatio(t){this.uniforms.pixelRatio.value=t}}const g=e=>e&&e.constructor===Float32Array,D=e=>[e.r,e.g,e.b],p=e=>e instanceof w||e instanceof V||e instanceof I,y=e=>Array.isArray(e)?e:p(e)?e.toArray():[e,e,e];function s(e,t,i){return r.useMemo(()=>{if(t!==void 0){if(g(t))return t;if(t instanceof d){const a=Array.from({length:e*3},()=>D(t)).flat();return Float32Array.from(a)}else if(p(t)||Array.isArray(t)){const a=Array.from({length:e*3},()=>y(t)).flat();return Float32Array.from(a)}return Float32Array.from({length:e},()=>t)}return Float32Array.from({length:e},i)},[t])}const G=r.forwardRef(({noise:e=1,count:t=100,speed:i=1,opacity:a=1,scale:f=1,size:v,color:n,children:u,...b},h)=>{r.useMemo(()=>S({SparklesImplMaterial:$}),[]);const o=r.useRef(null),A=_(l=>l.viewport.dpr),m=y(f),x=r.useMemo(()=>Float32Array.from(Array.from({length:t},()=>m.map(z.randFloatSpread)).flat()),[t,...m]),P=s(t,v,Math.random),C=s(t,a),E=s(t,i),M=s(t*3,e),O=s(n===void 0?t*3:t,g(n)?n:new d(n),()=>1);return F(l=>{o.current&&o.current.material&&(o.current.material.time=l.clock.elapsedTime)}),r.useImperativeHandle(h,()=>o.current,[]),r.createElement("points",c({key:`particle-${t}-${JSON.stringify(f)}`},b,{ref:o}),r.createElement("bufferGeometry",null,r.createElement("bufferAttribute",{attach:"attributes-position",args:[x,3]}),r.createElement("bufferAttribute",{attach:"attributes-size",args:[P,1]}),r.createElement("bufferAttribute",{attach:"attributes-opacity",args:[C,1]}),r.createElement("bufferAttribute",{attach:"attributes-speed",args:[E,1]}),r.createElement("bufferAttribute",{attach:"attributes-color",args:[O,3]}),r.createElement("bufferAttribute",{attach:"attributes-noise",args:[M,3]})),u||r.createElement("sparklesImplMaterial",{transparent:!0,pixelRatio:A,depthWrite:!1}))});export{G as S,c as _,T as v};
