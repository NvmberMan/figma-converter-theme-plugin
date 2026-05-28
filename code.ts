figma.showUI(__html__, { width: 340, height: 500 });

figma.ui.onmessage = async (msg) => {
  const STORAGE_KEY = 'saved_themes';
  const getThemes = async () => await figma.clientStorage.getAsync(STORAGE_KEY) || [];

  // Menambah Tema Baru
  if (msg.type === 'save-theme') {
    const collections = await figma.variables.getLocalVariableCollectionsAsync();
    const snapshot = [];

    for (const collection of collections) {
      for (const id of collection.variableIds) {
        const variable = await figma.variables.getVariableByIdAsync(id);
        if (variable) {
          const firstModeId = Object.keys(variable.valuesByMode)[0];
          snapshot.push({
            name: variable.name,
            id: variable.id,
            type: variable.resolvedType,
            value: variable.valuesByMode[firstModeId]
          });
        }
      }
    }

    const themes = await getThemes();
    themes.push({ id: Date.now().toString(), name: msg.name, data: snapshot });
    await figma.clientStorage.setAsync(STORAGE_KEY, themes);
    
    figma.notify(`Tema "${msg.name}" berhasil disimpan!`);
    figma.ui.postMessage({ type: 'render-themes', themes });
  }

  // Mengambil Daftar Tema
  if (msg.type === 'load-themes') {
    const themes = await getThemes();
    figma.ui.postMessage({ type: 'render-themes', themes });
  }

  // Menerapkan Tema ke Figma
  if (msg.type === 'apply-theme') {
    const themes = await getThemes();
    const target = themes.find(t => t.id === msg.id);
    if (target) {
      for (const item of target.data) {
        const variable = await figma.variables.getVariableByIdAsync(item.id);
        if (variable) {
          const firstModeId = Object.keys(variable.valuesByMode)[0];
          variable.setValueForMode(firstModeId, item.value);
        }
      }
      figma.notify(`Tema "${target.name}" diterapkan!`);
    }
  }

  // Menghapus Tema
  if (msg.type === 'delete-theme') {
    let themes = await getThemes();
    themes = themes.filter(t => t.id !== msg.id);
    await figma.clientStorage.setAsync(STORAGE_KEY, themes);
    figma.ui.postMessage({ type: 'render-themes', themes });
    figma.notify("Tema telah dihapus");
  }

  // Export Satu Tema ke CSS
  if (msg.type === 'export-css-single') {
    const themes = await getThemes();
    const target = themes.find(t => t.id === msg.id);
    if (target) {
      const cssContent = generateCSSString(target);
      figma.ui.postMessage({ 
        type: 'download-css', 
        content: cssContent, 
        filename: `theme-${target.name.toLowerCase().replace(/\s+/g, '-')}.css` 
      });
    }
  }

  // Export Semua Tema ke CSS
  if (msg.type === 'export-css-all') {
      const themes = await getThemes();
      let finalCSS = "";
      themes.forEach((theme, index) => {
          finalCSS += generateCSSString(theme);
          if (index < themes.length - 1) finalCSS += "\n";
      });
      figma.ui.postMessage({ type: 'download-css', content: finalCSS, filename: 'themes.css' });
  }
};

// Helper untuk format variabel ke string CSS
function generateCSSString(theme) {
    const themeClassName = `.theme-${theme.name.toLowerCase().replace(/\s+/g, '-')}`;
    
    // Header File
    let str = `/* ==============================================
   Theme: ${theme.name}
   Auto-generated dari Figma Variables JSON
   Jangan edit manual — jalankan ulang script!
   ============================================== */

${themeClassName} {\n`;

    // 1. Kelompokkan variabel berdasarkan prefix (kata sebelum '/')
    const groups: { [key: string]: any[] } = {};

    theme.data.forEach(v => {
        // Ambil kategori dari nama (misal: "General/Primary" -> "GENERAL")
        const parts = v.name.split('/');
        const category = parts.length > 1 ? parts[0].toUpperCase() : "OTHER";
        
        if (!groups[category]) groups[category] = [];
        groups[category].push(v);
    });

    // 2. Loop setiap kategori untuk membuat blok CSS
    const categoryOrder = Object.keys(groups); // Bisa diatur urutannya jika mau

    categoryOrder.forEach((category, index) => {
        str += `\n    /* ================================================
       ${category}
       ================================================ */\n`;

        groups[category].forEach(v => {
            // Bersihkan nama: Ganti '/' jadi '-', lowercase, hapus spasi
            let cleanName = v.name.toLowerCase().replace(/\//g, '-').replace(/\s+/g, '-');
            
            let finalName = cleanName;
            let finalValue = "";

            if (v.type === 'COLOR') {
                // Pastikan format --color-[nama]-val
                if (!finalName.startsWith('color-')) finalName = 'color-' + finalName;
                if (!finalName.endsWith('-val')) finalName = finalName + '-val';

                const toHex = (n: number) => Math.round(n * 255).toString(16).padStart(2, '0');
                finalValue = `#${toHex(v.value.r)}${toHex(v.value.g)}${toHex(v.value.b)}`;
            } else {
                // Tipe FLOAT (Sizes)
                finalValue = `${v.value}px`;
            }

            // Alignment spasi (35 karakter) agar titik dua sejajar
            const padding = " ".repeat(Math.max(0, 35 - finalName.length));
            str += `    --${finalName}:${padding}${finalValue};\n`;
        });
    });

    str += `}\n`;
    return str;
}