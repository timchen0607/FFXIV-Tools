// ENNew, EXD, EXDEN, EXDOld, JPNew, JPOld
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const OpenCC = require("opencc-js");
const lib = require("./lib");
const { patienceDiffPlus } = require("./diff");
const progress = require("cli-progress");
const interface = { input: process.stdin, output: process.stdout };
const regAllHans =
  /^[\u201C\u201D\u3000-\u303f\u3040-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+$/;
const regHans =
  /[\u201C\u201D\u3000-\u303f\u3040-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+/;
const regJPHans = /[一-龠]+|[ぁ-ゔ]+|[ァ-ヴー]+|[々〆〤]+/u;
const regKana = /[ぁ-ゔ]+|[ァ-ヴー]+|[々〆〤]+/u;

// 模組列表
const options = {
  0: "將 Hex 編碼轉換為文字",
  1: "將簡體中文轉換為正體中文",
  2: "調整玩家姓名顯示模式",
  3: "版本更新（嚴格模式）",
  4: "版本更新（無視差異）",
  5: "整合他人版本",
  6: "Hex 編碼自動驗證（未開發）",
  7: "產生英文版中文化檔案",
  8: "恢復日文錯誤轉換",
  9: "偵測有無編碼錯誤",
  10: "版本微小差異",
  11: "循環測試用",
  12: "單項測試用",
};
//　檔案數量
const fileLength = 5962;
// format 字串
const format = (str) => str + "{bar}｜{percentage}%｜{value}/{total}";

const chooseModule = () => {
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
        readFiles("EXD").forEach((file, idx) => hex2txt(file, idx));
        break;
      case "1":
        const bar = new progress.SingleBar(
          { format: format("轉換進度：") },
          progress.Presets.shades_classic
        );
        bar.start(fileLength, 0);
        readFiles("EXD").forEach((file) => chs2cht(file, bar));
        bar.stop();
        break;
      case "2":
        readFiles("EXD").forEach((file) => namesType(file));
        break;
      case "3":
        readFiles("JPNew").forEach((file) => old2new(file));
        break;
      case "4":
        readFiles("JPNew").forEach((file) => old2new(file, false));
        break;
      case "5":
        readFiles("EXD").forEach((file) => integrate(file));
        break;
      case "6":
        break;
      case "7":
        readFiles("ENNew").forEach((file) => produceEnVer(file));
        break;
      case "8":
        readFiles("EXD").forEach((file) => cht2jp(file));
        break;
      case "9":
        readFiles("EXD").forEach((file) => hexCheck(file));
        break;
      case "10":
        readFiles("EXD").forEach((file) => charCompare(file));
        break;
      case "11":
        readFiles("EXD").forEach((file) => other(file));
        break;
      case "12":
        other2();
        break;
      default:
        rl.close();
    }
    rl.close();
  });
  rl.on("close", function () {
    console.log("程式執行結束~ Bye Bye!!!");
    process.exit();
  });
};
// 程式入口處
chooseModule();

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
    { format: format("讀取所有檔案：") },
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
    .replace(/"\r\n"|"\n"/g, '"QA荒987唐DC"')
    .replace(/\r\n|\n/g, "")
    .replace(/"QA荒987唐DC"/g, '"\n"')
    .split("\n");
  const bar = new progress.SingleBar(
    { format: format(file.padEnd(70, " ")) },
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

// 調整主角名稱顯示方式
const namesType = (EXD) => {
  const JPNew = EXD.replace("EXD", "JPNew");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const JPNewArr = fs.readFileSync(JPNew, "utf8").split("\n");
  const bar = new progress.SingleBar(
    { format: format(EXD.padEnd(70, " ")) },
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
    EXDArr[idx] = line;
    bar.increment();
  });
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  bar.stop();
};

// 將舊版本更新至新版本
const old2new = (JPNew, strict = true) => {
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
    { format: format(EXD.padEnd(70, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(JPNewArr.length, 0);
  JPNewArr.forEach((JPNewLine) => {
    const EXDStr = [];
    const index = JPNewLine.split(",")[0];
    const JPOldLine = JPOldArr.find((ele) => ele.indexOf(index) === 0);
    const EXDOldLine = EXDOldArr.find((ele) => ele.indexOf(index) === 0);
    const JPOldStr = JPOldLine ? JPOldLine.split('","') : null;
    const EXDOldStr = EXDOldLine ? EXDOldLine.split('","') : null;
    if (!regJPHans.test(JPNewLine)) {
      EXDStr.push(JPNewLine);
    } else if (!regKana.test(EXDOldLine) && JPNewLine === JPOldLine)
      EXDStr.push(EXDOldLine);
    else if (strict) {
      JPNewLine.split('","').forEach((str, i) => {
        if (!regJPHans.test(str) || str === '"') EXDStr.push(str);
        else if (
          JPOldStr &&
          EXDOldStr &&
          str === JPOldStr[i] &&
          EXDOldStr[i].length > 0 &&
          !regKana.test(EXDOldStr[i])
        )
          EXDStr.push(EXDOldStr[i]);
        else {
          let [x, y] = [-1, -1];
          JPOldArr.forEach((ele, num) => {
            let [a, b] = [-1, -1];
            if (x === -1 && y === -1) a = ele.indexOf(str) >= 0 ? num : a;
            if (a > -1 && b < 0) b = ele.split('","').indexOf(str) || -1;
            if (
              a > -1 &&
              b > -1 &&
              EXDOldArr[a].split('","')[b].length > 0 &&
              !regKana.test(EXDOldArr[a].split('","')[b])
            )
              [x, y] = [a, b];
          });
          if (x > -1 && y > -1) EXDStr.push(EXDOldArr[x].split('","')[y]);
          else EXDStr.push(str);
        }
      });
    } else {
      JPNewLine.split('","').forEach((str, i) => {
        if (!regJPHans.test(str) || str === '"' || !EXDOldStr) EXDStr.push(str);
        else if (!EXDOldStr[i] || EXDOldStr[i] === '"') EXDStr.push(str);
        else EXDStr.push(EXDOldStr[i]);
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
  bar.stop();
};

// 整合他人翻譯內容
const integrate = (EXD) => {
  const EXDOld = EXD.replace("EXD\\", "EXDOld\\");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const EXDOldArr = fs.readFileSync(EXDOld, "utf8").split("\n");
  const bar = new progress.SingleBar(
    { format: format(EXD.padEnd(70, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  EXDArr.forEach((line, idx) => {
    let newLine = line;
    line.split('","').forEach((str, x) => {
      strOld = EXDOldArr[idx] ? EXDOldArr[idx].split('","')[x] : null;
      if (
        regKana.test(str) &&
        !regKana.test(strOld) &&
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

// 英文版自動轉換
const produceEnVer = (ENNew) => {
  const EXD = ENNew.replace("ENNew\\", "EXD\\").replace("_en.exd", "_ja.exd");
  const EXDEN = ENNew.replace("ENNew\\", "EXDEN\\");
  const ENNewArr = fs.readFileSync(ENNew, "utf8").split("\n");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const EXDENArr = [];
  const bar = new progress.SingleBar(
    { format: format(ENNew.padEnd(70, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(ENNewArr.length, 0);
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
  const folder = EXDEN.split("\\");
  let folderPath = folder[0] + "\\";
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath);
  }
  if (!fs.existsSync("EXDEN")) fs.mkdirSync("EXDEN");
  fs.writeFileSync(EXDEN, EXDENArr.join("\n"));
  bar.stop();
};

// 將過度轉換中文轉回日文
const cht2jp = (EXD) => {
  const JPNew = EXD.replace("EXD", "JPNew");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const JPNewArr = fs.existsSync(JPNew)
    ? fs.readFileSync(JPNew, "utf8").split("\n")
    : [];
  const bar = new progress.SingleBar(
    { format: format(EXD.padEnd(70, " ")) },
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

// 偵測編碼錯誤
const hexCheck = (EXD) => {
  const content = fs.readFileSync(EXD, "utf8");
  if (content.indexOf("�") >= 0) console.log(EXD);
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
  EXDArr.forEach((EXDLine, idx) => {
    const EXDStr = EXDLine.split('","');
    const index = EXDStr[0] + '"';
    let JPOldStr = JPOldArr.find((ele) => ele.indexOf(index) === 0);
    let EXDOldStr = EXDOldArr.find((ele) => ele.indexOf(index) === 0);
    if (JPOldStr && EXDOldStr) {
      JPOldStr = JPOldStr.split('","');
      EXDOldStr = EXDOldStr.split('","');
      EXDStr.forEach((str, i) => {
        if (
          regKana.test(str) &&
          JPOldStr[i] &&
          EXDOldStr[i] &&
          !regKana.test(EXDOldStr[i])
        ) {
          const diff = patienceDiffPlus(str.split(""), JPOldStr[i].split(""));
          const char = [];
          const line = diff.lines.filter((x) => x.aIndex !== x.bIndex);
          line.forEach((x, xIdx) => {
            let y = line.filter(
              (y) => x.aIndex === y.bIndex && x.bIndex === y.aIndex
            );
            if (y[0]) {
              const yIdx = line.indexOf(y[0]);
              if (xIdx < yIdx)
                char.push([
                  x.line,
                  y[0].line,
                  String(str[x.aIndex - 1]) + x.line + str[x.aIndex + 1],
                  String(JPOldStr[i][y[0].bIndex - 1]) +
                    y[0].line +
                    JPOldStr[i][y[0].bIndex + 1],
                ]);
            } else {
              if (x.bIndex === -1) char.push(["", x.line]);
              else char.push([x.line, ""]);
            }
          });
          if (char.length > 0 && char.length <= 10 && EXDOldStr[i].length > 5) {
            if (EXD === "EXD\\actiontransient_0_ja.exd.csv") {
              char.forEach((el) => {
                JPOldStr[i] = JPOldStr[i].replace(el[3], el[2]);
                EXDOldStr[i] = EXDOldStr[i].replace(el[3], el[2]);
              });
              if (str === JPOldStr[i])
                EXDArr[idx] = EXDArr[idx].replace(str, EXDOldStr[i]);
            }
            console.log("===========================");
            console.log(str);
            console.log(JPOldStr[i]);
            console.log(EXDOldStr[i]);
            console.log(char.join("｜"));
            console.log("===========================");
          }
        }
      });
    }
  });
  if (EXD === "EXD\\actiontransient_0_ja.exd.csv")
    fs.writeFileSync(EXD, EXDArr.join("\n"));
};

// 其他測試用
const other = (EXD) => {
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  EXDArr.forEach((EXDLine) => {
    if (EXDLine[0] !== '"' && EXDLine[0]) console.log(EXD);
  });
};
const other2 = () => {
  // const fun = (url) => {
  //   const fdt = fs.readFileSync("./font/" + url);
  //   for (let i = 4; i < fdt.length / 16 - 1; i++) {
  //     fdt[i * 16 + 4] = fdt[i * 16];
  //   }
  //   fs.writeFileSync("./font/" + url, fdt);
  // };
  // const listA = [
  //   "jupiter_16.fdt",
  //   "jupiter_20.fdt",
  //   "jupiter_23.fdt",
  //   "jupiter_45.fdt",
  //   "jupiter_46.fdt",
  //   "jupiter_90.fdt",
  // ];
  // const listB = ["meidinger_16.fdt", "meidinger_20.fdt", "meidinger_40.fdt"];
  // const listC = [
  //   "miedingermid_10.fdt",
  //   "miedingermid_12.fdt",
  //   "miedingermid_14.fdt",
  //   "miedingermid_18.fdt",
  //   "miedingermid_36.fdt",
  // ];
  // const listD = [
  //   "trumpgothic_23.fdt",
  //   "trumpgothic_34.fdt",
  //   "trumpgothic_68.fdt",
  //   "trumpgothic_184.fdt",
  // ];
  // const listE = [
  //   "axis_12.fdt",
  //   "axis_14.fdt",
  //   "axis_18.fdt",
  //   "axis_36.fdt",
  //   "axis_96.fdt",
  // ];
  // listA.forEach((url) => fun(url));
  // listB.forEach((url) => fun(url));
  // listC.forEach((url) => fun(url));
  // listD.forEach((url) => fun(url));
  // listE.forEach((url) => fun(url));
  const url = "./font/axis_12.fdt";
  const fdt = fs.readFileSync(url);
  const fdt2 = fs.readFileSync("./font/axis_14.fdt");
  for (let i = 4; i < fdt.length / 16 - 1; i++) {
    for (let j = 4; j < 16; j++) {
      fdt[i * 16 + j] = fdt2[i * 16 + j];
    }
  }
  fs.writeFileSync(url, fdt);
};
