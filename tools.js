// 讀取使用者輸入
const readline = require("readline");
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

// 檔案路徑處理
const fs = require("fs");
const path = require("path");

// 進度條工具
const progress = require("cli-progress");

// 中文轉換工具
const OpenCC = require("opencc-js");
const cnDictionary = { ...require("./cn2tw"), ...require("./cn2tw-line"), ...require("./cn2tw-file") };

//#region Static

const options = [
  "將 Hex 編碼轉換為文字",
  "版本更新 [EXDOld, JPNew, JPOld]",
  "整合他人版本 [EXD, JPNew, CNNew, CNOld]",
  "處理簡體文本 [CNNew]",
  "處理魔光鍵影輸入 [EXD, ENNew]",
  "產生英文版檔案 [ENNew]",
];

const regHans = /[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]+/u;
const regEnglish = /^[A-Za-z0-9\s/,\-\.<>\?！'":&!\(\)\"]+/;
const regKana = /[\u3041-\u309F\u30A0-\u30FF\uFF66-\uFF9F\u31F0-\u31FF\u3099-\u309C]+|[々〆〤]+/u;
const regFullWidth = /[\uFF00-\uFFEF]+/u;
const regHasMark = /[■＄×△□◎○◇●★☆▼▽▲△<>«»（）…！？。※]+/u;
const regMark = /^[…！？。"!?？]+$/;

/**
 * 檔案特殊處理策略
 * 每個 key 對應檔名關鍵字，可包含：
 * - forceReplace: (boolean) 是否強制取代未動過的日文
 * - preprocess: (function) 處理整行 cells 的移位或特殊邏輯
 * - cellRules: (object) 針對特定索引欄位的規則
 */
const FILE_POLICIES = {
  orchestrion: {
    forceReplace: true,
    cellRules: {
      1: (str, strOth, strJP) => {
        // 如果原本是日文且 CNNew 提供的是英文 (通常是曲名)，則允許替換
        if (regKana.test(str) && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  action: {
    cellRules: {
      1: (str, strOth, strJP) => {
        // 技能檔案的第二欄 (索引 1) 如果原本是日文且 CNNew 提供的是英文，也允許替換
        if (regKana.test(str) && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  quest: {
    cellRules: {
      1: (str, strOth, strJP) => {
        // 任務檔案的第二欄 (索引 1) 如果原本是日文且 CNNew 提供的是英文，也允許替換
        if (regKana.test(str) && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
      2: (str, strOth, strJP) => {
        // 任務檔案的第三欄 (索引 2) 如果原本是日文且 CNNew 提供的是英文，也允許替換
        if (str === '海兵魂"' && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
    },
    updateCellRules: {
      2: (newVal, oldJPVal, oldEXDVal) => {
        // 第三欄 (索引 2) 就算 EXDOld 是英文，只要 JPNew 是日文，就允許被取代 (繼承舊翻譯)
        if (regKana.test(newVal) && isEnglishLabel(oldEXDVal)) {
          return oldEXDVal;
        }
        return null;
      },
    },
  },
  cabinetsubcategory: {
    cellRules: {
      2: (str, strOth, strJP) => {
        // 第三欄 (索引 2) 如果包含紅蓮祭、守護天節、星芒祭則不整合
        if (["紅蓮祭", "守護天節", "星芒祭"].some((k) => str.includes(k))) {
          return str;
        }
        return null;
      },
    },
  },
  massivepccontent: {
    cellRules: {
      3: (str, strOth, strJP) => {
        // 第四欄 (索引 3) 如果原本是日文且 CNNew 提供的是英文，也允許替換
        if (regKana.test(str) && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  creditlisttext: {
    cellRules: {
      1: (str, strOth, strJP) => {
        // 第二欄 (索引 1) 如果原本是日文且 CNNew 提供的是英文，也允許替換
        if (regKana.test(str) && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  racingchocoboname: {
    forceReplace: true,
    cellRules: {
      1: (str, strOth, strJP) => {
        if (strJP !== undefined && str === strJP && regHans.test(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  title_0: { forceReplace: true },
  enpcresident: {
    forceReplace: true,
    cellRules: {
      3: (str, strOth, strJP, strCNO, currentCells, otherCells) => {
        // 最高優先級：只要來源有意義的文字（含中、日、英文句子），即使原文是空的也允許整合
        if (isTranslatable(otherCells[9]) && !isTranslatable(currentCells[9])) {
          return otherCells[9];
        }
        return null;
      },
    },
  },
  pvpranktransient_0: { forceReplace: true },
  tripletriadcard: {
    cellRules: {
      1: (str, strOth, strJP) => {
        // 如果與日版一致且 CN 提供的是中文翻譯，則進行替換
        if (strJP !== undefined && str === strJP && regHans.test(strOth)) {
          return strOth;
        }
        // 回傳 null 代表不符合特殊規則，繼續執行後續的通用判斷邏輯
        return null;
      },
    },
  },
  wkscosmotoolname: {
    cellRules: {
      1: (str, strOth, strJP) => {
        if (strJP !== undefined && str === strJP && regHans.test(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  textcommandparam: {
    cellRules: {
      1: (str, strOth, strJP) => {
        if (strJP !== undefined && str === strJP && regHans.test(strOth)) {
          return strOth;
        }
        // 新增：如果原文是日文且 CNNew 提供的是英文，也允許替換
        if (regKana.test(str) && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  relicnotecategory: {
    cellRules: {
      1: (str, strOth, strJP) => {
        if (strJP !== undefined && str === strJP && regHans.test(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  deepdungeonentrance: {
    cellRules: {
      2: (str, strOth, strJP) => {
        if (strJP !== undefined && str === strJP && regHans.test(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  bnpcname: {
    cellRules: {
      1: (str, strOth, strJP) => {
        if (strJP !== undefined && str === strJP && regHans.test(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  contentgauge: {
    cellRules: {
      2: (str, strOth, strJP) => {
        if (strJP !== undefined && str === strJP && regHans.test(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  companiontransient: {
    cellRules: {
      3: (str, strOth, strJP) => {
        // 第四欄如果 CNNew 有中文，即使目前內容是 "..." 也強制替換
        if (regHans.test(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  mounttransient: {
    cellRules: {
      3: (str, strOth, strJP) => {
        // 第四欄如果 CNNew 有中文，即使目前內容是 "..." 也強制替換
        if (regHans.test(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  completejournal: {
    cellRules: {
      6: (str, strOth, strJP) => {
        // 第七欄 (索引 6) 如果原本是日文且 CNNew 提供的是英文，也允許替換
        if (regKana.test(str) && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  voiceman: {
    cellRules: {
      1: (str, strOth, strJP) => {
        // 第二欄：包含點號時，除非來源有中文否則不整合
        if (str.includes("…")) {
          return regHans.test(strOth) ? strOth : str;
        }
        return null;
      },
      2: (str, strOth, strJP) => {
        // 第三欄：包含點號時，除非來源有中文否則不整合
        if (regKana.test(str)) {
          return !regKana.test(strOth) ? strOth : str;
        }
        // 第三欄：包含點號時，除非來源有中文否則不整合
        if (str.includes("…")) {
          return regHans.test(strOth) ? strOth : str;
        }
        return null;
      },
    },
  },
  instancecontenttextdata: {
    updateRules: {
      forceInheritIds: ["37631", "37632", "37633"],
    },
    cellRules: {
      1: (str, strOth, strJP) => {
        // 任務檔案的第三欄 (索引 2) 如果原本是日文且 CNNew 提供的是英文，也允許替換
        if (str === '水平線を渡る神よ"' && isEnglishLabel(strOth)) {
          return strOth;
        }
        return null;
      },
    },
  },
  completion: {
    cellRules: {
      5: (str, strOth, strJP) => {
        // 第六欄 (索引 5) 強制不整合，維持原樣
        return str;
      },
    },
  },
  companion: {
    updateRules: {
      inheritOnMark: true,
    },
  },
};

//#endregion

//#region Utils

const format = (str) => str.padEnd(30, " ") + "{bar}｜{percentage}%｜{value}/{total}";
const pgsConfig = (str) => [{ format: format(str), barsize: 30 }, progress.Presets.shades_classic];

const question = (query) => {
  return new Promise((resolve) => rl.question(query, resolve));
};

const checkFolder = (path) => path && fs.existsSync(path);

const mkdir = (path) => {
  const folder = path.split("\\");
  let folderPath = folder[0] + "\\";
  if (!folder[0] || !checkFolder(folder[0])) fs.mkdirSync(folder[0]);
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!folder[0] || !checkFolder(folderPath)) fs.mkdirSync(folderPath);
  }
};

const readFilesPath = (folder) => {
  const fileList = [];
  const readPath = (folder) =>
    fs.readdirSync(folder).forEach((item) => {
      const stats = fs.statSync(path.join(folder, item)).isDirectory();
      if (stats) readPath(path.join(folder, item));
      else fileList.push(path.join(folder, item));
    });
  readPath(folder);
  return fileList;
};

// 統一的檔案讀取與標準化
const readLines = (file) => {
  if (!fs.existsSync(file)) return [];
  let content = fs.readFileSync(file, "utf8");
  if (content.startsWith("\uFEFF")) content = content.slice(1);

  return content
    .replaceAll(/"\r*\n+"/g, `"\n"`)
    .replaceAll(/(?<!")(\r+|\n+)|(\r+|\n+)(?!")/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
};

// 統一的寫入函式 (帶 BOM)
const writeExdFile = (file, lines) => {
  const content = "\uFEFF" + lines.filter((l) => !!l).join("\n");
  fs.writeFileSync(file, content, "utf8");
};

// 判斷是否為純英文標籤 (排除布林、數字、系統保留字)
const isEnglishLabel = (s) => {
  if (!s || s.length < 2) return false;
  const sys = ["true", "false", "default", "none", "id", "type"];
  if (sys.includes(s.toLowerCase())) return false;
  // 擴張標點符號：允許 , : ' ! ? & ( )
  return /^[A-Za-z0-9\s/,\-\.<>\?！'":&!\(\)\"]+$/.test(s);
};

// 智慧判斷函式：判斷是否為「可翻譯的文字內容」
const isTranslatable = (s) => {
  if (!s || s === "0" || s.toLowerCase() === "true" || s.toLowerCase() === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return false;
  return (
    regKana.test(s) ||
    regHans.test(s) ||
    regFullWidth.test(s) ||
    regHasMark.test(s) ||
    regMark.test(s) ||
    /[\!\?]+/.test(s) ||
    s.includes("<hex:")
  );
};

//#endregion

//#region Lobby

const lobby = async () => {
  const width = 50;
  console.log("");
  console.log(`╔${Array(width + 1).join("═")}╗`);
  options.forEach((opt, idx) => console.log(`  ${idx}. ${opt}`));
  console.log("  如需停止請按下 Ctrl + C 關閉程式");
  console.log(`╚${Array(width + 1).join("═")}╝`);
  console.log("");

  let folder;
  let module = Number(await question("請選擇要執行的模組："));
  while (module >= options.length || module < 0) {
    console.log("請輸入正確的模組編號！");
    module = Number(await question("請選擇要執行的模組："));
  }
  console.log(`預計將要執行的模組：[${options[module]}]`);

  switch (module) {
    case 0:
      while (!folder || !checkFolder(folder)) {
        folder = await question("請輸入要執行的資料夾名稱：");
      }
      const hexFiles = readFilesPath(folder);
      const hexBar = new progress.SingleBar(...pgsConfig("Hex 轉換進度："));
      hexBar.start(hexFiles.length, 0);
      hexFiles.forEach((file) => {
        hex2txt(file);
        hexBar.increment();
      });
      hexBar.stop();
      break;
    case 1:
      const updateFiles = readFilesPath("JPNew");
      const updateBar = new progress.SingleBar(...pgsConfig("版本更新進度："));
      updateBar.start(updateFiles.length, 0);
      updateFiles.forEach((file) => {
        old2new(file);
        updateBar.increment();
      });
      updateBar.stop();
      break;
    case 2:
      const mergeFiles = readFilesPath("EXD");
      const mergeBar = new progress.SingleBar(...pgsConfig("整合對照進度："));
      mergeBar.start(mergeFiles.length, 0);
      mergeFiles.forEach((file) => {
        mergeOthers(file);
        mergeBar.increment();
      });
      mergeBar.stop();
      // 執行後處理 (例如 addon 特殊邏輯)
      const postMergeBar = new progress.SingleBar(...pgsConfig("後處理進度："));
      postMergeBar.start(mergeFiles.length, 0);
      mergeFiles.forEach((file) => {
        processPostMerge(file);
        postMergeBar.increment();
      });
      postMergeBar.stop();
      break;
    case 3:
      await processCNNew();
      break;
    case 4:
      await processKtgTypeWordTextData();
      break;
    case 5:
      await processENNew();
      break;
  }
  console.log(`[${options[module]}] 已完成！`);
  lobby();
};
lobby();

//#endregion

//#region Functions

const hex2txt = (file) => {
  const sourceLines = readLines(file);

  const transformHex = (oldHex) => {
    const hexContent = oldHex.replace(/<hex:|>/g, "");
    const buf = Buffer.from(hexContent, "hex");
    let result = "";
    let lastHex = "";

    let i = 0;
    while (i < buf.length) {
      let char = null;
      let bytesToSkip = 0;
      const b1 = buf[i];

      // 僅處理潛在的多位元 UTF-8 序列 (b1 >= 0x80)
      if (b1 >= 0x80) {
        if (b1 >= 0xe0 && b1 < 0xf0 && i + 2 < buf.length) {
          // 3 bytes (大多數中日文字)
          if ((buf[i + 1] & 0xc0) === 0x80 && (buf[i + 2] & 0xc0) === 0x80) {
            const potential = buf.slice(i, i + 3).toString("utf8");
            if (
              regHans.test(potential) ||
              regKana.test(potential) ||
              regFullWidth.test(potential) ||
              /[\u3000-\u303F\u2000-\u206F]/.test(potential) ||
              regHasMark.test(potential)
            ) {
              char = potential;
              bytesToSkip = 3;
            }
          }
        } else if (b1 >= 0xc0 && b1 < 0xe0 && i + 1 < buf.length) {
          // 2 bytes
          if ((buf[i + 1] & 0xc0) === 0x80) {
            const potential = buf.slice(i, i + 2).toString("utf8");
            if (
              regHans.test(potential) ||
              regKana.test(potential) ||
              regFullWidth.test(potential) ||
              /[\u3000-\u303F\u2000-\u206F]/.test(potential) ||
              regHasMark.test(potential)
            ) {
              char = potential;
              bytesToSkip = 2;
            }
          }
        } else if (b1 >= 0xf0 && b1 < 0xf8 && i + 3 < buf.length) {
          // 4 bytes
          if ((buf[i + 1] & 0xc0) === 0x80 && (buf[i + 2] & 0xc0) === 0x80 && (buf[i + 3] & 0xc0) === 0x80) {
            const potential = buf.slice(i, i + 4).toString("utf8");
            if (regHans.test(potential) || regKana.test(potential) || regFullWidth.test(potential)) {
              char = potential;
              bytesToSkip = 4;
            }
          }
        }
      }

      if (char) {
        if (lastHex) {
          result += `<hex:${lastHex}>`;
          lastHex = "";
        }
        result += char;
        i += bytesToSkip;
      } else {
        lastHex += buf[i].toString(16).toUpperCase().padStart(2, "0");
        i++;
      }
    }

    if (lastHex) result += `<hex:${lastHex}>`;
    return result.replaceAll(/<hex:>/g, "");
  };

  const newLines = sourceLines.map((line) => {
    line = line.replaceAll(/>\x03/g, "03>").replaceAll(/\x03/g, "<hex:03>").replaceAll("\uFEFF", "");
    line = line.replaceAll(/<hex:.*?>/g, (match) => transformHex(match));
    return line;
  });

  newLines.sort((a, b) => {
    const x = parseInt(a.split(",")[0].slice(1, a.split(",")[0].length - 1));
    const y = parseInt(b.split(",")[0].slice(1, b.split(",")[0].length - 1));
    return x - y;
  });
  writeExdFile(file, newLines);
  if (file.includes("_chs.exd")) fs.renameSync(file, file.replace("_chs.exd", "_ja.exd"));
  if (file.includes("_tc.exd")) fs.renameSync(file, file.replace("_tc.exd", "_ja.exd"));
};

const processCNNew = async () => {
  const folder = "CNNew";
  if (!checkFolder(folder)) return;

  const files = readFilesPath(folder);
  const bar = new progress.SingleBar(...pgsConfig("CNNew 處理進度："));
  bar.start(files.length, 0);

  const tagFull = "<hex:022903EB0203>";
  const tagName = "<hex:022C0DFF07022903EB0203FF02200203>";
  const playerTagsReg = `(${tagFull}|${tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`;

  files.forEach((file) => {
    let lines = readLines(file);
    let content = lines.join("\n");

    // 1. 簡轉繁
    content = OpenCC.CustomConverter(cnDictionary.prepare)(content);
    content = OpenCC.Converter({ from: "cn", to: "twp" })(content);
    cnDictionary.default.forEach((item) => (content = OpenCC.CustomConverter(item)(content)));
    cnDictionary.line.forEach((item) => (content = OpenCC.CustomConverter(item)(content)));

    let fName = path.basename(file, ".exd.csv");
    if (cnDictionary[fName]) {
      cnDictionary[fName].forEach((item) => (content = OpenCC.CustomConverter(item)(content)));
    }

    // 2. 智慧對照與姓名模式
    const jpPath = file.replace("CNNew", "JPNew");
    let processedLines = content.split("\n");

    if (fs.existsSync(jpPath)) {
      const jpLines = readLines(jpPath);
      const jpMap = new Map();
      jpLines.forEach((l) => {
        const id = l.split('","')[0];
        if (id) jpMap.set(id, l);
      });

      processedLines = processedLines.map((line) => {
        const id = line.split('","')[0];
        const jpLine = jpMap.get(id);
        if (!jpLine || !line.includes('","')) return line;

        const cells = line.slice(1, -1).split('","');
        const jpCells = jpLine.slice(1, -1).split('","');

        const updatedCells = cells.map((str, x) => {
          const strJP = jpCells[x];
          if (strJP === undefined) return str;

          let newStr = str;
          // 先移除中點符號再判定是否含有假名，避免因點號導致誤還原
          const checkStr = newStr.replace(/[・·‧ー]/g, "");
          if (regKana.test(checkStr) && newStr !== strJP) newStr = strJP;

          if (strJP.includes(tagName) && newStr.includes(tagFull)) newStr = newStr.replaceAll(tagFull, tagName);
          else if (strJP.includes(tagFull) && newStr.includes(tagName)) newStr = newStr.replaceAll(tagName, tagFull);
          newStr = newStr.replace(new RegExp(`([\\u4E00-\\u9FFF])${playerTagsReg}`, "g"), "$1 $2");
          newStr = newStr.replace(new RegExp(`${playerTagsReg}([\\u4E00-\\u9FFF])`, "g"), "$1 $2");

          return newStr;
        });
        return '"' + updatedCells.join('","') + '"';
      });
    }

    writeExdFile(file, processedLines);
    bar.increment();
  });
  bar.stop();
};

const processENNew = async () => {
  const folder = "ENNew";
  if (!checkFolder(folder)) return;

  const files = readFilesPath(folder);
  const bar = new progress.SingleBar(...pgsConfig("ENNew 處理進度："));
  bar.start(files.length, 0);

  files.forEach((file) => {
    const enExdDir = file.replace("ENNew\\", `ENEXD\\`);
    if (path.basename(file).startsWith("ktgtypewordtextdata_0")) {
      mkdir(enExdDir);
      fs.copyFileSync(file, enExdDir);
      bar.increment();
      return;
    }

    // 尋找對應的中文原始檔
    let exdPath = file.replace("ENNew\\", `..\\FFXIV-TWN\\EXDOG\\`).replace("_en.exd", "_ja.exd");
    if (!fs.existsSync(exdPath)) {
      bar.increment();
      return;
    }

    const targetLines = readLines(file); // 英文結構檔
    const sourceLines = readLines(exdPath); // 中文翻譯檔

    // 建立中文資料索引
    const sourceMap = new Map();
    sourceLines.forEach((line) => {
      const id = line.split('","')[0];
      if (id) sourceMap.set(id, line);
    });

    const outputLines = targetLines.map((line) => {
      const id = line.split('","')[0];
      const sourceLine = sourceMap.get(id);
      if (!sourceLine || !line.includes('","')) return line;

      const targetCells = line.split('","');
      const sourceCells = sourceLine.split('","');

      const updatedCells = targetCells.map((str, x) => {
        const strSource = sourceCells[x];
        if (strSource === undefined) return str;

        // 優化判斷：如果原始資料是可翻譯文本 (中文) 且不含日文假名，則替換進去
        if (isTranslatable(strSource) && !regKana.test(strSource)) {
          return strSource;
        }
        return str;
      });

      return updatedCells.join('","');
    });

    mkdir(enExdDir);
    writeExdFile(enExdDir, outputLines);
    bar.increment();
  });

  bar.stop();
};

const processKtgTypeWordTextData = async () => {
  const exdFile = path.join("EXD", "ktgtypewordtextdata_0_ja.exd.csv");
  const enNewFile = path.join("ENNew", "ktgtypewordtextdata_0_en.exd.csv");

  if (!fs.existsSync(exdFile)) throw new Error(`找不到 EXD 檔案：${exdFile}`);
  if (!fs.existsSync(enNewFile)) throw new Error(`找不到 ENNew 檔案：${enNewFile}`);

  const exdLines = readLines(exdFile);
  const enNewLines = readLines(enNewFile);
  const englishById = new Map();

  enNewLines.forEach((line) => {
    if (!line.includes('","')) return;
    const cells = line.split('","');
    if (cells[1] && /[A-Za-z]/.test(cells[1]) && isEnglishLabel(cells[1])) {
      englishById.set(cells[0], cells[1]);
    }
  });

  let changedRows = 0;
  const updatedLines = exdLines.map((line) => {
    if (!line.includes('","')) return line;
    const cells = line.split('","');
    const englishText = englishById.get(cells[0]);
    if (englishText === undefined || cells.length < 2) return line;
    if (cells[1] === englishText) return line;

    cells[1] = englishText;
    changedRows++;
    return cells.join('","');
  });

  if (changedRows > 0) writeExdFile(exdFile, updatedLines);
  console.log(`已更新 ${changedRows} 筆魔光鍵影英文文本。`);
};

/**
 * 版本更新核心決策邏輯：決定是否從舊版翻譯 (EXDOld) 繼承內容到新版 (EXDNew)
 */
const decideTranslation = (id, index, newVal, oldJPVal, oldEXDVal, policy) => {
  // 如果沒有舊版翻譯，直接回傳新版日文
  if (!oldEXDVal || oldEXDVal === "0" || oldEXDVal === '""' || oldEXDVal === '"') return newVal;

  // 執行自定義更新規則
  if (policy?.updateCellRules?.[index]) {
    const ruleResult = policy.updateCellRules[index](newVal, oldJPVal, oldEXDVal);
    if (ruleResult !== null) return ruleResult;
  }

  // 1. 基本一致性判斷：如果日文沒變
  const isJPSame = oldJPVal === newVal;

  // 從 Policy 讀取規則
  const updateRules = policy?.updateRules;
  const cleanID = id.replace(/"/g, "");
  const forceInherit = updateRules?.forceInheritIds?.includes(cleanID);

  const isOldTransValid = (regHans.test(oldEXDVal) || regFullWidth.test(oldEXDVal) || forceInherit) && !regMark.test(oldEXDVal);

  if (isJPSame && isOldTransValid) {
    // 排除純標點符號或特定空值
    if (regMark.test(newVal) && !forceInherit) return newVal;

    // 如果新值含有漢字、假名或英文，且舊翻譯有意義
    if (regHans.test(newVal) || regKana.test(newVal) || regEnglish.test(newVal) || forceInherit) {
      return oldEXDVal;
    }

    // 特殊處理特定檔案類型（如 companion）的標點符號繼承
    if (updateRules?.inheritOnMark && regMark.test(newVal)) return oldEXDVal;
  }

  // 2. 標記處理：如果新值含有特殊標記符號，優先考慮繼承舊版漢字翻譯
  if ((regHasMark.test(newVal) || regMark.test(newVal)) && isOldTransValid) {
    return oldEXDVal;
  }

  return newVal;
};

const old2new = (JPNewPath) => {
  const EXDNewDir = JPNewPath.replace("JPNew", "EXD");
  const JPOldPath = JPNewPath.replace("JPNew", "JPOld");
  const EXDOldPath = JPNewPath.replace("JPNew", "EXDOld");

  const JNLines = readLines(JPNewPath);
  const JOLines = fs.existsSync(JPOldPath) ? readLines(JPOldPath) : [];
  const EOLines = fs.existsSync(EXDOldPath) ? readLines(EXDOldPath) : [];

  // 1. 建立「內容索引」：Key 是日文內容（排除ID），Value 是對應的舊翻譯與行號
  const buildContentIndex = (jpLines, exdLines) => {
    const index = new Map();
    jpLines.forEach((line, i) => {
      const exdLine = exdLines[i];
      if (!exdLine) return;

      const cells = line.split('","');
      const content = cells.slice(1).join('","'); // 排除 ID 的純內容

      if (!index.has(content)) index.set(content, []);
      index.get(content).push({ id: cells[0], exdLine, rowIdx: i });
    });
    return index;
  };

  // 2. 建立「ID 索引」：用於傳統的精確匹配
  const buildIdMap = (lines) => {
    const map = new Map();
    lines.forEach((line) => {
      const id = line.split('","', 1)[0];
      if (id) map.set(id, line);
    });
    return map;
  };

  const contentIndex = buildContentIndex(JOLines, EOLines);
  const joIdToIdx = new Map();
  JOLines.forEach((line, i) => joIdToIdx.set(line.split('","', 1)[0], i));

  // 記錄已使用的舊版行號，避免重複對應
  const usedOldRowIdxs = new Set();
  const ENResults = [];

  // 取得目前檔案的策略 (用於版本更新)
  const policyKey = Object.keys(FILE_POLICIES).find((key) => JPNewPath.toLowerCase().includes(key));
  const policy = FILE_POLICIES[policyKey];

  JNLines.forEach((JNLine, currentIdx) => {
    const cells = JNLine.split('","');
    const id = cells[0];

    if (cells.length <= 1) {
      ENResults.push(JNLine);
      return;
    }

    const currentContent = cells.slice(1).join('","');
    let matchedOldJP = null;
    let matchedOldEXD = null;

    // --- 嚴格匹配策略 ---

    // A. 優先嘗試「ID + 內容」完全一致且未被使用的匹配 (最安全)
    const joIdx = joIdToIdx.get(id);
    if (joIdx !== undefined && !usedOldRowIdxs.has(joIdx)) {
      const oldContent = JOLines[joIdx].split('","').slice(1).join('","');
      if (oldContent === currentContent) {
        matchedOldJP = JOLines[joIdx];
        matchedOldEXD = EOLines[joIdx];
        usedOldRowIdxs.add(joIdx);
      }
    }

    // B. 若 A 失敗，嘗試在舊版搜尋「內容完全一致」且「未被使用」的行 (處理位移)
    if (!matchedOldJP && contentIndex.has(currentContent)) {
      const candidates = contentIndex.get(currentContent).filter((c) => !usedOldRowIdxs.has(c.rowIdx));
      if (candidates.length > 0) {
        // 找一個物理位置（行號）最接近的舊資料
        const bestMatch = candidates.reduce((prev, curr) =>
          Math.abs(curr.rowIdx - currentIdx) < Math.abs(prev.rowIdx - currentIdx) ? curr : prev,
        );
        matchedOldJP = JOLines[bestMatch.rowIdx];
        matchedOldEXD = bestMatch.exdLine;
        usedOldRowIdxs.add(bestMatch.rowIdx);
      }
    }

    // 如果內容微調或完全新插入，不進行任何匹配，保持為新版日文
    // 這確保了後續整合他人版本時，能正確識別並填入新翻譯

    const JOCells = matchedOldJP ? matchedOldJP.split('","') : null;
    const EOCells = matchedOldEXD ? matchedOldEXD.split('","') : null;

    const currentEXDCells = cells.map((val, i) => {
      if (i === 0) return val;
      return decideTranslation(id, i, val, JOCells?.[i], EOCells?.[i], policy);
    });

    ENResults.push(currentEXDCells.join('","'));
  });

  mkdir(EXDNewDir);
  writeExdFile(EXDNewDir, ENResults);
};

const mergeOthers = (file) => {
  const otherFile = file.replace("EXD\\", `CNNew\\`);
  const cnOldFile = file.replace("EXD\\", "CNOld\\");
  const JPNew = file.replace("EXD\\", "JPNew\\");

  if (!fs.existsSync(otherFile)) return;

  const currentLines = readLines(file);
  const otherLines = readLines(otherFile);
  const jpLines = fs.existsSync(JPNew) ? readLines(JPNew) : [];
  const cnOldLines = fs.existsSync(cnOldFile) ? readLines(cnOldFile) : [];

  const otherMap = new Map();
  otherLines.forEach((l) => otherMap.set(l.split('","')[0], l));
  const jpMap = new Map();
  jpLines.forEach((l) => jpMap.set(l.split('","')[0], l));
  const cnOldMap = new Map();
  cnOldLines.forEach((l) => cnOldMap.set(l.split('","')[0], l));

  // 取得目前檔案的策略 (不區分大小寫)
  const policyKey = Object.keys(FILE_POLICIES).find((key) => file.toLowerCase().includes(key));
  const policy = FILE_POLICIES[policyKey];

  const newLines = currentLines.map((line) => {
    const id = line.split('","')[0];
    const otherLine = otherMap.get(id);
    const jpLine = jpMap.get(id);
    const cnOldLine = cnOldMap.get(id);

    if (otherLine && line.includes('","')) {
      let currentCells = line.split('","');
      const otherCells = otherLine.split('","');
      const jpCells = jpLine ? jpLine.split('","') : [];
      const cnOldCells = cnOldLine ? cnOldLine.split('","') : [];

      // 執行前置處理策略
      if (policy && policy.preprocess) {
        currentCells = policy.preprocess(currentCells, otherCells, jpCells);
      }

      const updatedCells = currentCells.map((str, x) => {
        const strOth = otherCells[x];
        const strJP = jpCells[x];
        const strCNO = cnOldCells[x];

        // 1. 特定欄位規則
        if (policy && policy.cellRules && policy.cellRules[x]) {
          const ruleResult = policy.cellRules[x](str, strOth, strJP, strCNO, currentCells, otherCells);
          if (ruleResult !== null) return ruleResult;
        }

        // 如果來源是空的或無效的 CSV 欄位殘留，則不整合
        if (!strOth || strOth === "" || strOth === '"' || strOth === '""') return str;

        if (!isTranslatable(str)) return str;

        const isUntouchedJp = strJP !== undefined && str === strJP;
        const checkStr = str.replace(/[・·‧ー]/g, "");
        const hasKana = regKana.test(checkStr);
        const hasHans = regHans.test(str);
        const othHasKana = regKana.test(strOth.replace(/[・·‧ー]/g, ""));
        const isTargetPattern = regFullWidth.test(str) || regHasMark.test(str);

        // 改良判定邏輯：
        // 1. 如果有假名，或是跟日文版完全一樣，則需要替換。
        // 2. 如果是特殊格式 (全形符號等)，但前提是它「不含漢字」，才視為待替換的日文格式。
        let shouldReplace = (hasKana || isUntouchedJp || (isTargetPattern && !hasHans)) && !/^（★.+$/.test(str);

        // 套用策略中的強制替換
        if (policy && policy.forceReplace && (hasKana || isUntouchedJp)) {
          shouldReplace = true;
        }

        // 排除掉新簡中含有假名的情況 (保護已翻譯內容)
        if (othHasKana && !hasKana && hasHans) shouldReplace = false;

        // 新增邏輯：當 EXD 已翻譯 (!= JP) 但與舊簡中一致 (== CNO)，代表是通用翻譯，套用新簡中的更新
        if (!shouldReplace && strJP !== undefined && str !== strJP && str === strCNO) {
          if (!othHasKana && isTranslatable(strOth)) {
            shouldReplace = true;
          }
        }

        // 判定是否執行替換
        if (shouldReplace && isTranslatable(strOth)) {
          const isSrcPureMarks = regMark.test(str);
          const hasKanaInSrc = regKana.test(str);

          // 如果原文只是標點符號且無假名，則維持原文 (不整合)
          if (isSrcPureMarks && !hasKanaInSrc) {
            return str;
          }

          // 其他情況（如含有假名），即使 CNNew 只是標點符號也進行整合
          return strOth;
        }

        return str;
      });
      return updatedCells.join('","');
    }
    return line;
  });

  writeExdFile(file, newLines);
};

/**
 * 針對特定檔案的後處理邏輯 (例如 addon_0_ja)
 * 檢查是否有連續的英文+日文行對應到中文+空行的情況
 */
const processPostMerge = (file) => {
  const fileNameLower = file.toLowerCase();

  // 只處理 addon 檔案
  if (!fileNameLower.includes("addon_0_")) return;

  processAddonSpecial(file);
};

/**
 * 針對 addon_0_ja 的特殊處理
 * 當 EXD 中有「英文行 + 日文行」組合，對應 CNNew 是「中文行 + 空行」時
 * 將 EXD 的日文行替換為 CNNew 的中文行
 */
const processAddonSpecial = (file) => {
  const cnNewFile = file.replace("EXD\\", "CNNew\\");

  if (!fs.existsSync(cnNewFile)) return;

  const exdLines = readLines(file);
  const cnNewLines = readLines(cnNewFile);

  // 建立 CNNew 的 ID 到行的映射
  const cnNewMap = new Map();
  cnNewLines.forEach((line) => {
    const id = line.split('","')[0];
    cnNewMap.set(id, line);
  });

  let hasChanges = false;
  const updatedLines = [];
  let skipNext = false;

  for (let i = 0; i < exdLines.length; i++) {
    // 如果上一個迭代已經處理過這一行，則跳過
    if (skipNext) {
      skipNext = false;
      continue;
    }

    const currentLine = exdLines[i];
    const nextLine = i + 1 < exdLines.length ? exdLines[i + 1] : null;

    // 檢查是否符合特殊模式
    if (nextLine && currentLine.includes('","') && nextLine.includes('","')) {
      const currentCells = currentLine.split('","');
      const nextCells = nextLine.split('","');
      const currentId = currentCells[0];
      const nextId = nextCells[0];

      // 移除引號後進行 ID 數值比較
      const currentIdNum = parseInt(currentId.replace(/"/g, ""));
      const nextIdNum = parseInt(nextId.replace(/"/g, ""));

      // 必須是連續的 ID
      if (!isNaN(currentIdNum) && !isNaN(nextIdNum) && nextIdNum === currentIdNum + 1) {
        // 移除末尾引號後獲取內容
        const currentContent = currentCells[1]?.replace(/"$/g, "") || "";
        const nextContent = nextCells[1]?.replace(/"$/g, "") || "";

        // 檢查 EXD 中是否為「英文行 + 日文行」的組合
        if (isEnglishLabel(currentContent) && regKana.test(nextContent)) {
          const cnCurrLine = cnNewMap.get(currentId);
          const cnNextLine = cnNewMap.get(nextId);

          if (cnCurrLine && cnNextLine) {
            const cnCurrCells = cnCurrLine.split('","');
            const cnNextCells = cnNextLine.split('","');
            const cnCurrContent = cnCurrCells[1]?.replace(/"$/g, "") || "";
            const cnNextContent = cnNextCells[1]?.replace(/"$/g, "") || "";

            // 檢查 CNNew 中是否為「中文行 + 空行」的組合
            if (regHans.test(cnCurrContent) && (!cnNextContent || cnNextContent === "" || cnNextContent === '"')) {
              // 執行替換：將日文行的內容替換為中文
              updatedLines.push(currentLine); // 先添加英文行（不變）
              const replacedCells = nextCells.slice();
              replacedCells[1] = cnCurrContent + '"'; // 加回末尾引號
              updatedLines.push(replacedCells.join('","')); // 再添加已替換的日文行
              hasChanges = true;
              skipNext = true; // 標記跳過下一行
              continue;
            }
          }
        }
      }
    }

    updatedLines.push(currentLine);
  }

  if (hasChanges) {
    writeExdFile(file, updatedLines);
  }
};

//#endregion
