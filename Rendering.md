# Rendering the small planet

Run `启动比赛版.cmd` and open http://localhost:8140/. The game uses the device profile by default. Add `?mob` or `?pc` to select a profile for QA. The wardrobe preview is a separate studio scene.

The daylight probe is derived from [Spruit Sunrise](https://polyhaven.com/a/spruit_sunrise) from Poly Haven (CC0). The included 512 × 256 linear RGBA half-float image is downsampled from the 1K Radiance panorama, centered on the brightest azimuth and limited to 22 before prefiltering to avoid counting the direct solar disc twice. Three.js generates a PMREM once. The surface shader rotates lookups with local gravity and the sun.

Materials keep authored surface maps. Objects without detailed maps share a procedural packed normal and roughness texture. Graphics such as labels, particles, and the HUD keep their own shading. Glossy surfaces use previous-frame screen-space reflections with the HDRI for missing samples. Occlusion, soft shadows and motion are real-time approximations. Motion uses depth reprojection with up to four moving bounds and a rider protection mask. Animated limbs do not carry independent per-bone velocities.

The temporal buffer resets on camera cuts, view switches and resizes. Reduced motion turns off shutter blur. Mobile resolution scales down under load. The renderer removes screen-space reflection tracing below 89% scale and shutter blur below 84%. Devices without renderable float textures use an 8-bit target with direct and hemisphere lighting.

Use `?debug&mob&pandatest&mailtest` to run the scene checks. Use `?debug&mob&bench&ridebench` to run the ride benchmark. Actual phone performance depends on GPU, pixel ratio and thermals.
