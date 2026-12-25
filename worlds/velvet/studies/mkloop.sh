# frames from .shots/velvet/loop -> public/worlds/velvet/loop.mp4, last moments melting into the first
cd "$(dirname "$0")/../../.."
rm -rf .shots/velvet/keep/loop && mkdir -p .shots/velvet/keep/loop
for f in .shots/velvet/loop/*-loop-*.png; do n=$(echo "$f" | sed 's/.*-loop-\([0-9]*\)\.png/\1/'); ln -s "$PWD/$f" .shots/velvet/keep/loop/$n.png; done
N=$(ls .shots/velvet/keep/loop | wc -l | tr -d ' '); echo "$N frames"
OFF=$(echo "scale=4; $N/30-0.4" | bc)
ffmpeg -y -v error -framerate 30 -i .shots/velvet/keep/loop/%03d.png -framerate 30 -t 0.4 -i .shots/velvet/keep/loop/%03d.png \
 -filter_complex "[0]trim=start=0.4,setpts=PTS-STARTPTS[a];[a][1]xfade=transition=fade:duration=0.4:offset=$(echo "$OFF-0.4" | bc),scale=960:600:flags=lanczos,format=yuv420p" \
 -c:v libx264 -preset slow -crf 17 -movflags +faststart -an public/worlds/velvet/loop.mp4
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,duration,pix_fmt -of csv public/worlds/velvet/loop.mp4; ls -la public/worlds/velvet
