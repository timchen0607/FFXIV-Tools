// ENNew, EXD, EXDEN, EXDOld, JPNew, JPOld
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const OpenCC = require("opencc-js");
const lib = require("./library");
require("colors");
const Diff = require("diff");
const progress = require("cli-progress");
const interface = { input: process.stdin, output: process.stdout };
const regAllHans =
  /^[\u201C\u201D\u3000-\u303f\u3040-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+$/;
const regHans =
  /[\u201C\u201D\u2026\u3000-\u303f\u3040-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+/;
const regEnglish = /^[A-Za-z\s/-<>]+/;
const regJPHans = /[一-龠]+|[ぁ-ゔ]+|[ァ-ヴー]+|[々〆〤]+/u;
const regKana = /[ぁ-ゔ]+|[ァ-ヴー]+|[々〆〤]+/u;

// 模組列表
const options = {
  0: "將 Hex 編碼轉換為文字[EXD]",
  1: "將簡體中文轉換為正體中文[EXD]",
  2: "版本更新（嚴格模式）[JPNew,JPOld,EXDOld]",
  3: "版本更新（無視差異）[JPNew,JPOld,EXDOld]",
  4: "版本更新（中服嚴格）[JPNew,JPOld,EXDOld]",
  5: "版本更新（中服無視）[JPNew,JPOld,EXDOld]",
  6: "整合他人版本[EXD,EXDOth]",
  7: "調整玩家姓名顯示模式[EXD,JPNew]",
  8: "恢復日文過度轉換[EXD,JPNew]",
  9: "產生各版本中文化檔案[ENNew,FFXIV-TWN]",
  10: "版本差異[EXD,JPOld,EXDOld]",
};
// 檔案數量
const fileLength = 6180;
// 對齊填充寬度
const pad = 60;
// 差異字數長度
const diffCount = 15;
// 差異忽略
const diffText = [["", "", "", ""]];
// format 字串
const format = (str) => str + "{bar}｜{percentage}%｜{value}/{total}";
const fmtPath = (str) =>
  str
    .replace(".exd.csv", "")
    .replace("\\quest\\", "\\q\\")
    .replace("\\custom\\", "\\c\\")
    .replace("\\cut_scene\\", "\\c_s\\")
    .padEnd(pad, " ");

// 程式入口處
(() => {
  const rl = readline.createInterface(interface);
  console.log("========================================");
  for (const [idx, opt] of Object.entries(options)) {
    console.log(`${parseInt(idx)}. ${opt}`);
  }
  console.log("========================================");
  rl.question("要執行哪個模組呢?", (chosen) => {
    if (options[chosen]) console.log("開始執行：" + options[chosen]);
    switch (chosen) {
      case "0":
        readFiles("EXD").forEach((file) => hex2txt(file));
        break;
      case "1":
        const bar = new progress.SingleBar(
          { format: format("轉換進度："), barsize: 20 },
          progress.Presets.shades_classic
        );
        bar.start(fileLength, 0);
        readFiles("EXD").forEach((file) => chs2cht(file, bar));
        bar.stop();
        break;
      case "2":
        readFiles("JPNew").forEach((file) => old2new(file, true, true));
        break;
      case "3":
        readFiles("JPNew").forEach((file) => old2new(file, true, false));
        break;
      case "4":
        readFiles("JPNew").forEach((file) => old2new(file, false, true));
        break;
      case "5":
        readFiles("JPNew").forEach((file) => old2new(file, false, false));
        break;
      case "6":
        readFiles("EXD").forEach((file) => integrate(file));
        break;
      case "7":
        readFiles("EXD").forEach((file) => namesType(file));
        break;
      case "8":
        readFiles("EXD").forEach((file) => cht2jp(file));
        break;
      case "9":
        readFiles("../FFXIV-TWN/EXD").forEach((file) => produceJaVer(file));
        readFiles("ENNew").forEach(
          (file) => (hex2txt(file), produceEnVer(file))
        );
        break;
      case "A":
        readFiles("EXD").forEach((file) => charCompare(file));
        break;
      default:
        rl.close();
    }
    if (options[chosen]) console.log(options[chosen] + "執行完畢！");
    rl.close();
  });
  rl.on("close", function () {
    console.log("程式執行結束~ Bye Bye!!!");
    process.exit();
  });
})();

// 讀取資料夾下全部檔案
const readFiles = (dir) => {
  const fileList = [];
  const readPath = (dir) => {
    fs.readdirSync(dir).forEach((item) => {
      const fullPath = path.join(dir, item);
      const stats = fs.statSync(fullPath).isDirectory();
      if (stats) readPath(fullPath);
      else {
        bar.increment();
        fileList.push(fullPath);
      }
    });
  };
  const bar = new progress.SingleBar(
    { format: format("讀取所有檔案："), barsize: 20 },
    progress.Presets.shades_classic
  );
  bar.start(fileLength, 0);
  readPath("./" + dir);
  bar.stop();
  return fileList;
};

// 將 Hex 轉換成文字
const hex2txt = (file) => {
  let convert = false;
  const content = fs
    .readFileSync(file, "utf8")
    .replace(
      "<hex:020921E802FF01FF03C2A2FF03C2AAFF03C2A7FF03C2BEFF03C2BDFF03C2BCFF03C2B603>",
      "<hex:02091FE802FF01FF0263FF0261FF0273FF036361FF036373FF036173FF0463617303>"
    )
    .replace(
      "https://na.finalfantasyxiv.com/lodestone/playguide/?utm_source=game&utm_medium=main_menu&utm_campaign=playguide",
      "https://forms.gle/ipnKKou4FKV1hJ1e8"
    )
    .replace(
      "https://jp.finalfantasyxiv.com/lodestone/playguide/?utm_source=game&utm_medium=main_menu&utm_campaign=playguide",
      "https://forms.gle/ipnKKou4FKV1hJ1e8"
    )
    .replace(/"\r\n"|"\n"/g, '"QA荒987唐DC"')
    .replace(/\r\n|\n/g, "")
    .replace(/"QA荒987唐DC"/g, '"\n"')
    .split("\n");
  const bar = new progress.SingleBar(
    { format: format(fmtPath(file)), barsize: 20 },
    progress.Presets.shades_classic
  );
  bar.start(content.length, 0);
  content.forEach((line, index) => {
    line = line.replace(/>/g, "03>").replace(//g, "<hex:03>");
    let hexArr = line.match(/<hex:.*?>/g);
    if (hexArr)
      hexArr.forEach((oldHex) => {
        let hexStr = (newHex = oldHex);
        hexStr = hexStr.replace(/<hex:|>/g, "");
        for (let i = 0; i <= hexStr.length - 6; i += 2) {
          const hex = hexStr.slice(i, i + 6);
          try {
            const str = decodeURIComponent(
              hex.replace(/\s+/g, "").replace(/[0-9A-F]{2}/g, "%$&")
            );
            if (!regAllHans.test(str)) continue;
            newHex = newHex.replace(hex, `>${str}<hex:`);
          } catch {
            continue;
          }
        }
        newHex = newHex.replace(/<hex:>/g, "");
        if (oldHex !== newHex) convert = true;
        line = line.replace(oldHex, newHex);
      });
    content[index] = line;
    bar.increment();
  });
  content.sort((a, b) => {
    const x = parseInt(a.split(",")[0].slice(1, a.split(",")[0].length - 1));
    const y = parseInt(b.split(",")[0].slice(1, b.split(",")[0].length - 1));
    return x - y;
  });
  fs.writeFileSync(file, content.join("\n"));
  bar.stop();
  if (convert) hex2txt(file);
  else {
    let newFile = file.replace("_chs.exd", "_ja.exd");
    // newFile = newFile.replace("_en.exd", "_ja.exd");
    fs.renameSync(file, newFile);
  }
};

// 將簡體中文轉換成正體中文
const chs2cht = (file, bar) => {
  let text = fs.readFileSync(file, "utf8");
  text = OpenCC.CustomConverter(lib.prepare)(text);
  text = OpenCC.Converter({ from: "cn", to: "twp" })(text);
  lib.default.forEach((item) => (text = OpenCC.CustomConverter(item)(text)));
  let fName = file.split("\\");
  fName = fName[fName.length - 1].replace(".exd.csv", "");
  if (lib[fName])
    lib[fName].forEach((item) => (text = OpenCC.CustomConverter(item)(text)));
  fs.writeFileSync(file, text);
  bar.increment();
};

// 將過度轉換中文轉回日文
const cht2jp = (EXD) => {
  const JPNew = EXD.replace("EXD", "JPNew");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const JPNewArr = fs.existsSync(JPNew)
    ? fs.readFileSync(JPNew, "utf8").split("\n")
    : [];
  const bar = new progress.SingleBar(
    { format: format(fmtPath(EXD)), barsize: 20 },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  EXDArr.forEach((EXDLine, x) => {
    const EXDStr = EXDLine.split('","');
    const JPNewStr = JPNewArr[x].split('","');
    EXDStr.forEach((str, y) => {
      if (regKana.test(str) && str !== JPNewStr[y])
        EXDArr[x] = EXDArr[x].replace(str, JPNewStr[y]);
    });
    bar.increment();
  });
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  bar.stop();
};

// 將舊版本更新至新版本
const old2new = (JPNew, saveDict, strict) => {
  const JPOld = JPNew.replace("JPNew", "JPOld");
  const EXDOld = JPNew.replace("JPNew", "EXDOld");
  const EXD = JPNew.replace("JPNew", "EXD");
  const JPNewArr = fs.readFileSync(JPNew, "utf8").split("\n");
  const JPOldArr = fs.existsSync(JPOld)
    ? fs.readFileSync(JPOld, "utf8").split("\n")
    : [];
  const EXDOldArr = fs.existsSync(EXDOld)
    ? fs.readFileSync(EXDOld, "utf8").split("\n")
    : [];
  let EXDArr = [];
  const bar = new progress.SingleBar(
    { format: format(fmtPath(EXD)), barsize: 20 },
    progress.Presets.shades_classic
  );
  bar.start(JPNewArr.length, 0);
  const dic = JSON.parse(fs.readFileSync("./dict.json", "utf8"));
  JPNewArr.forEach((JPNewLine) => {
    const EXDStr = [];
    const index = JPNewLine.split(",")[0];
    const JOLine = JPOldArr.find((ele) => ele.indexOf(index) === 0);
    const EOLine = EXDOldArr.find((ele) => ele.indexOf(index) === 0);
    const JOStr = JOLine ? JOLine.split('","') : null;
    const EOStr = EOLine ? EOLine.split('","') : null;
    if (
      !regKana.test(EOLine) &&
      regHans.test(EOLine) &&
      JPNewLine === JOLine &&
      saveDict
    )
      EXDStr.push(EOLine);
    else if (strict) {
      JPNewLine.split('","').forEach((str, i) => {
        const flagA = JOStr && EOStr && JOStr[i] && EOStr[i];
        const check = (str) => str !== '"' && str !== "0" && str !== '0"';
        if (flagA) {
          diffText.forEach((x) => {
            JOStr[i] = JOStr[i].replaceAll(x[0], x[1]);
            EOStr[i] = EOStr[i].replaceAll(x[2], x[3]);
          });
        }
        if (
          (!regJPHans.test(str) && !regEnglish.test(str)) ||
          str === "True" ||
          str === 'True"' ||
          str === "False" ||
          str === 'False"' ||
          str === "FF" ||
          str === 'FF"' ||
          str === '"'
        )
          EXDStr.push(str);
        else if (
          flagA &&
          str === JOStr[i] &&
          EOStr[i].length > 0 &&
          !regKana.test(EOStr[i]) &&
          check(EOStr[i])
        ) {
          EXDStr.push(EOStr[i]);
          if (saveDict) dic[str] = dic[str] || EOStr[i];
        } else if (dic[str]) EXDStr.push(dic[str]);
        else {
          let [x, y] = [-1, -1];
          JPOldArr.forEach((ele, num) => {
            diffText.forEach((x) => (ele = ele.replaceAll(x[0], x[1])));
            let [a, b] = [-1, -1];
            if (x === -1 && y === -1) a = ele.indexOf(str) >= 0 ? num : a;
            if (a > -1 && b < 0) b = ele.split('","').indexOf(str) || -1;
            const temp = EXDOldArr[a] ? EXDOldArr[a].split('","')[b] : null;
            if (temp && temp.length > 0 && !regKana.test(temp)) [x, y] = [a, b];
          });
          let strTemp = null;
          if (EXDOldArr[x]) {
            strTemp = EXDOldArr[x].split('","')[y];
            diffText.forEach((x) => (strTemp = strTemp.replaceAll(x[2], x[3])));
          }
          if (strTemp && check(strTemp)) {
            EXDStr.push(strTemp);
            if (saveDict) dic[str] = dic[str] || EOStr[i];
          } else EXDStr.push(str);
        }
      });
    } else {
      JPNewLine.split('","').forEach((str, i) => {
        if (
          (!regJPHans.test(str) && !regEnglish.test(str)) ||
          str === "True" ||
          str === 'True"' ||
          str === "False" ||
          str === 'False"' ||
          str === "FF" ||
          str === 'FF"' ||
          str === '"' ||
          !EOStr
        )
          EXDStr.push(str);
        else if (!EOStr[i] || EOStr[i] === '"') EXDStr.push(str);
        else EXDStr.push(EOStr[i]);
      });
    }
    EXDArr.push(EXDStr.join('","'));
    bar.increment();
  });
  const folder = EXD.split("\\");
  let folderPath = folder[0] + "\\";
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath);
  }
  if (!fs.existsSync("EXD")) fs.mkdirSync("EXD");
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  fs.writeFileSync("./dict.json", JSON.stringify(dic));
  bar.stop();
};

// 整合他人翻譯內容
const integrate = (EXD) => {
  const EXDOld = EXD.replace("EXD\\", "EXDOth\\");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const EXDOldArr = fs.readFileSync(EXDOld, "utf8").split("\n");
  const bar = new progress.SingleBar(
    { format: format(fmtPath(EXD)), barsize: 20 },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  EXDArr.forEach((line, idx) => {
    let newLine = line;
    line.split('","').forEach((str, x) => {
      strOld = EXDOldArr[idx] ? EXDOldArr[idx].split('","')[x] : null;
      if (
        (regKana.test(str) || regEnglish.test(str)) &&
        str !== "True" &&
        str !== 'True"' &&
        str !== "False" &&
        str !== 'False"' &&
        str !== "FF" &&
        str !== 'FF"' &&
        !regKana.test(strOld) &&
        !/^[…！？。"]+$/.test(strOld) &&
        strOld !== "0" &&
        strOld !== '0"' &&
        strOld !== '"' &&
        strOld
      )
        newLine = newLine.replace(str, strOld);
    });
    EXDArr[idx] = newLine;
    bar.increment();
  });
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  bar.stop();
};

// 比對版本微小差異
const charCompare = (EXD) => {
  const JPOld = EXD.replace("EXD", "JPOld");
  const EXDOld = EXD.replace("EXD", "EXDOld");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const JPOldArr = fs.existsSync(JPOld)
    ? fs.readFileSync(JPOld, "utf8").split("\n")
    : [];
  const EXDOldArr = fs.existsSync(EXDOld)
    ? fs.readFileSync(EXDOld, "utf8").split("\n")
    : [];
  EXDArr.forEach((EXDLine) => {
    const EXDStr = EXDLine.split('","');
    const index = EXDStr[0] + '"';
    let JOStr = JPOldArr.find((ele) => ele.indexOf(index) === 0);
    let EOStr = EXDOldArr.find((ele) => ele.indexOf(index) === 0);
    if (JOStr && EOStr) {
      (JOStr = JOStr.split('","')), (EOStr = EOStr.split('","'));
      EXDStr.forEach((str, i) => {
        if (
          regKana.test(str) &&
          JOStr[i] &&
          EOStr[i] &&
          EOStr[i] !== '"' &&
          EOStr[i] !== "0" &&
          EOStr[i] !== '0"' &&
          !regKana.test(EOStr[i])
        ) {
          const diff = Diff.diffChars(str, JOStr[i]);
          if (diff.length !== diffCount) return;
          diff.forEach((part) => {
            const color = part.added ? "green" : part.removed ? "red" : "grey";
            process.stderr.write(part.value[color]);
          });
          console.log("\n===========================");
          console.log(str);
          console.log(JOStr[i]);
          console.log(EOStr[i]);
          console.log("===========================");
        }
      });
    }
  });
};

// 調整主角名稱顯示方式
const namesType = (EXD) => {
  const JPNew = EXD.replace("EXD", "JPNew");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const JPNewArr = fs.readFileSync(JPNew, "utf8").split("\n");
  const bar = new progress.SingleBar(
    { format: format(fmtPath(EXD)), barsize: 20 },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  EXDArr.forEach((line, idx) => {
    const full = "<hex:022903EB0203>";
    const name = "<hex:022C0DFF07022903EB0203FF02200203>";
    if (line.indexOf(full) > 0 && JPNewArr[idx].indexOf(name) > 0)
      line = line.replace(full, name);
    line = line
      .replaceAll(/\s*<hex:022903EB0203>\s*/g, ` ${full} `)
      .replaceAll(/\s*<hex:022C0DFF07022903EB0203FF02200203>\s*/g, ` ${name} `);
    const hexString = line.match(/「[^「」]+「/g) || [];
    hexString.forEach((item) => {
      let t = 0;
      const temp = item.replace(/「/g, (m) => (++t === 2 ? "」" : m));
      line = line.replace(item, temp);
    });
    (EXDArr[idx] = line), bar.increment();
  });
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  bar.stop();
};

// 自動產生多版本
const mkdir = (path) => {
  const folder = path.split("\\");
  let folderPath = folder[0] + "\\";
  if (!fs.existsSync(folder[0])) fs.mkdirSync(folder[0]);
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath);
  }
};
const produceJaVer = (path) => {
  const newPathOG = path.replace("..\\FFXIV-TWN\\EXD", "TW[OG]");
  const EXD = fs.readFileSync(path, "utf8");
  const bar = new progress.SingleBar(
    { format: format(fmtPath(newPathOG)), barsize: 20 },
    progress.Presets.shades_classic
  );
  bar.start(1, 0), mkdir(newPathOG);
  fs.writeFileSync(newPathOG, EXD.replaceAll("艾奧傑亞", "艾歐澤亞"));
  bar.increment(), bar.stop();
};
const produceEnVer = (ENNew) => {
  const EXD = ENNew.replace("ENNew\\", "..\\FFXIV-TWN\\EXD\\").replace(
    "_en.exd",
    "_ja.exd"
  );
  const newPath = ENNew.replace("ENNew\\", "TW[EN]\\");
  const newPathOG = ENNew.replace("ENNew\\", "TW[ENOG]\\");
  const ENNewArr = fs.readFileSync(ENNew, "utf8").split("\n");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const EXDENArr = [];
  const bar = new progress.SingleBar(
    { format: format(fmtPath(newPath)), barsize: 20 },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  ENNewArr.forEach((line, idx) => {
    const EXDENStr = [];
    line.split('","').forEach((str, x) => {
      strEXD = EXDArr[idx].split('","')[x];
      if (regHans.test(strEXD) && !regKana.test(strEXD)) EXDENStr.push(strEXD);
      else EXDENStr.push(str);
    });
    EXDENArr.push(EXDENStr.join('","'));
    bar.increment();
  });
  mkdir(newPath), mkdir(newPathOG);
  fs.writeFileSync(newPath, EXDENArr.join("\n"));
  fs.writeFileSync(
    newPathOG,
    EXDENArr.join("\n").replaceAll("艾奧傑亞", "艾歐澤亞")
  );
  bar.stop();
};
