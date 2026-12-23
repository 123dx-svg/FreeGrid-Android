<!-- 底栏与侧栏共用。小尺寸只保留明暗面、星环和两颗彗星。 -->
<span aria-hidden="true"></span>

<style>
  span {
    display:inline-block;
    position:relative;
    width:30px;
    height:22px;
    flex:none;
    background:radial-gradient(circle at 44% 37%,#e3f6ff,#74caff 13%,#3060af 27%,#192c55 39%,transparent 42%);
    filter:drop-shadow(0 0 4px #60b4ff50);
  }
  span::before,span::after {
    content:"";
    position:absolute;
    transform:rotate(-30deg);
    border-radius:50%;
  }
  span::before {
    inset:6px 0;
    border:1.4px solid #64b9f6;
    border-top-color:transparent;
    border-right-color:#edb861;
  }
  span::after {
    width:3px;height:3px;left:2px;top:14px;
    background:#aff1ff;box-shadow:25px 3px #ffce73;
  }
</style>
