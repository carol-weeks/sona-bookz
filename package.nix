# SPDX-License-Identifier: AGPL-3.0-or-later
# Book Adventures With Sona. Copyright (C) 2026 Carol and Josh (jhdrummer3).
{ lib, stdenv, gjs, gtk3, gobject-introspection, wrapGAppsHook3, gst_all_1, at-spi2-core
, gsettings-desktop-schemas, libsoup_3, glib-networking, python3, espeak-ng, procps }:

stdenv.mkDerivation {
  pname = "sona-bookz";
  version = "1.2.0";
  src = lib.cleanSource ./.;
  nativeBuildInputs = [ wrapGAppsHook3 gobject-introspection ];
  # Soup and glib-networking fetch from the Internet Archive; GStreamer streams and plays the
  # books (souphttpsrc, MP3, and scaletempo for faster or slower reading).
  buildInputs = [ gjs gtk3 at-spi2-core gsettings-desktop-schemas libsoup_3 glib-networking
    gst_all_1.gstreamer gst_all_1.gst-plugins-base gst_all_1.gst-plugins-good gst_all_1.gst-libav ];
  dontBuild = true;
  doCheck = true;
  checkPhase = ''
    ${gjs}/bin/gjs tests/test_bookz.js
  '';
  installPhase = ''
    runHook preInstall
    d=$out/share/sona-bookz
    mkdir -p $d/www $d/linux $out/bin
    cp www/books_data.js www/bookz.js www/sounds.js $d/www/
    cp linux/main.js linux/makesounds.js linux/speak_helper.py linux/app_voices.py $d/linux/
    cat > $out/bin/sona-bookz <<SH
    #!${stdenv.shell}
    exec ${gjs}/bin/gjs $d/linux/main.js "\$@"
    SH
    chmod +x $out/bin/sona-bookz
    install -Dm644 data/org.sona.Bookz.desktop $out/share/applications/org.sona.Bookz.desktop
    install -Dm644 data/org.sona.Bookz.svg $out/share/icons/hicolor/scalable/apps/org.sona.Bookz.svg
    runHook postInstall
  '';
  preFixup = ''
    gappsWrapperArgs+=(--prefix PATH : ${lib.makeBinPath [ python3 espeak-ng procps gjs ]})
  '';
  meta = {
    description = "Book Adventures With Sona: free audiobooks for blind and sighted readers, kids to adults";
    license = lib.licenses.agpl3Plus;
    mainProgram = "sona-bookz";
    platforms = lib.platforms.linux;
  };
}
