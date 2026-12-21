// Apply the 2027 site's sky, glass, and typography to the original email markup.
// The recap copy, stat sections, and table layout stay in RecapEmail.
export function websiteTheme(landscape: string, pixelFont: string) {
  return `
@import url("https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800&display=swap");
@font-face{font-family:"Geist Pixel Square";src:url("${pixelFont}") format("woff2");font-weight:400 900;font-display:swap}
.website-recap .email-body,.website-recap .email-body>table>tbody>tr>td{
  background-color:#c3e9f5!important;color:#1f3b2c!important;
}
.website-recap .email-body>table>tbody>tr>td{
  background-image:url("${landscape}");background-position:center;background-size:100% 100%;background-repeat:no-repeat;
}
.website-recap .recap-container{
  background-color:#effbf6!important;background-color:rgba(239,251,246,.89)!important;
  color:#1f3b2c!important;border:1px solid #fff;border-radius:24px;box-shadow:0 16px 44px #0b1a3a33;
}
.website-recap .recap-container p,.website-recap .recap-container a{
  font-family:Nunito,"Segoe UI",Arial,sans-serif!important;
}
.website-recap .recap-container h1,.website-recap .recap-container h2{
  font-family:"Geist Pixel Square","MS Sans Serif",monospace!important;font-weight:700!important;letter-spacing:0!important;
}
.website-recap .email-banner{
  background-color:#d8f4ff!important;color:#0b1a3a!important;border:1px solid #ffffff;
  letter-spacing:.14em!important;
}
.website-recap .recap-greeting{font-weight:800!important;color:#0e664d!important}
.website-recap .email-ink,.website-recap .email-muted,.website-recap .points-value,.website-recap .email-point-label{color:#1f3b2c!important}
.website-recap .character-panel,.website-recap .feature-panel{
  color:#1f3b2c!important;border:1px solid #fff!important;box-shadow:0 10px 24px #0b1a3a16;
}
.website-recap .character-panel{
  background-color:#d8f4ff!important;background-image:linear-gradient(145deg,#f8fdff,#dcf7ff 49%,#cdf4e7);
}
.website-recap .character-copy h2,.website-recap .character-copy p:first-child{color:#0e664d!important}
.website-recap .character-image{
  margin:auto;box-sizing:border-box;aspect-ratio:1;object-fit:contain;padding:15px;
  border-radius:50%;border:2px solid #ffffffdc;
  background:radial-gradient(ellipse at 28% 22%,#ffffffd9 0%,#ffffff00 17%),
    radial-gradient(ellipse at 72% 79%,#ffffffae 0%,#ffffff00 12%),
    radial-gradient(circle at 42% 35%,#ffffff2b 45%,#8de5f56b 71%,#d5bfff85 85%,#ffffffd9 98%);
  box-shadow:inset 0 0 12px #ffffffcf,0 8px 18px #416ced30;
}
@media (prefers-reduced-motion:no-preference){
  .website-recap .character-image{animation:cusec-recap-float 4s ease-in-out infinite}
  @keyframes cusec-recap-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
}
.website-recap .feature-panel{background-color:#f4fffc!important;background-color:rgba(244,255,252,.94)!important;border-color:#b7e8df!important}
.website-recap .email-point,.website-recap .email-collectible{background-color:#f4fffc!important;border-color:#dff6ee!important}
.website-recap .email-collectible.is-teal{background-color:#dff8f4!important}
.website-recap .email-collectible.is-missing{background-color:#f2f8ea!important}
.website-recap .email-lime{background-color:#c3e956!important;color:#1f3b2c!important}
.website-recap .email-signup{background-color:#1f3b2c!important;color:#f4fffc!important;border:1px solid #dff6ee}
.website-recap .email-signup-button,.website-recap .email-signup-button span{background-color:#c3e956!important;color:#1f3b2c!important;}
@media only screen and (max-width:480px){
  .website-recap .email-body>table>tbody>tr>td{background-size:cover}
  .website-recap .recap-container{border-radius:16px}
  .website-recap .character-image{margin:0 auto 8px;padding:10px}
}
`;
}
