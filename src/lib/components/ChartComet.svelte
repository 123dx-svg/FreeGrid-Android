<svelte:options namespace="svg" />
<script lang="ts">
  import { onMount } from "svelte";

  let {center,radius,head="#88eaff",tail="#9477ff",reverse=false,dual=false}:{
    center:number;radius:number;head?:string;tail?:string;reverse?:boolean;dual?:boolean
  }=$props();
  const id=$props.id();
  let node:SVGGElement;
  let visible=$state(false);
  onMount(()=>{
    const observer=new IntersectionObserver(([entry])=>visible=entry.isIntersecting);
    observer.observe(node);
    return ()=>observer.disconnect();
  });
</script>

<g bind:this={node} transform={"translate("+center+" "+center+") scale("+(reverse?-1:1)*radius/100+" "+radius/100+")"} pointer-events="none" aria-hidden="true">
  <defs>
    <linearGradient id={id+"-tail"} x1="-100" y1="0" x2="0" y2="-100" gradientUnits="userSpaceOnUse">
      <stop stop-color={tail} stop-opacity="0"/>
      <stop offset=".35" stop-color={tail} stop-opacity=".45"/>
      <stop offset=".82" stop-color={head} stop-opacity=".92"/>
      <stop offset="1" stop-color="white"/>
    </linearGradient>
    <radialGradient id={id+"-glow"}>
      <stop stop-color="white" stop-opacity=".95"/>
      <stop offset=".3" stop-color={head} stop-opacity=".7"/>
      <stop offset="1" stop-color={head} stop-opacity="0"/>
    </radialGradient>
    <g id={id+"-light"}>
      <path d="M-100 0 A100 100 0 0 1 0 -100" stroke={"url(#"+id+"-tail)"} stroke-width="8" opacity=".16" fill="none"/>
      <path d="M-100 0 C-100 -55 -55 -102 0 -102 L0 -98 C-55 -98 -100 -55 -100 0Z" fill={"url(#"+id+"-tail)"} stroke="none"/>
      <circle cy="-100" r="11" fill={"url(#"+id+"-glow)"} stroke="none"/>
      <path d="M0 -107 Q0 -100 8 -100 Q0 -100 0 -93 Q0 -100 -8 -100 Q0 -100 0 -107" fill="white" stroke="none"/>
      <circle cy="-100" r="2.5" fill="white" stroke="none"/>
    </g>
  </defs>
  <g class="track" class:visible>
    <use href={"#"+id+"-light"}/>
    {#if dual}<use href={"#"+id+"-light"} transform="rotate(180)" opacity=".56"/>{/if}
  </g>
</g>

<style>
  .track {transform-origin:0px 0px;transform:rotate(40deg)}
  @media(prefers-reduced-motion:no-preference) {
    .track.visible {animation:orbit 11s linear infinite}
    @keyframes orbit {from{transform:rotate(40deg)}to{transform:rotate(400deg)}}
  }
</style>
