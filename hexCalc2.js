let newHexString = (hexString =
  "0208F20128E4E9451CFFF2011E0208F20118E0E94957FFF2010E024804F201F803024904F201F903E8BFBDE58AA0E69588E69E9CEFBC9A02490201030248020103E887AAE8BAABE381AB024804F201F403024904F201F503E3808CE3839EE382A6E383B3E38386E383B3E38390E382B9E382BFE383BCE5AE9FE8A18CE58FAFE3808D02490201030248020103E38292E4BB98E4B88EE38199E3828B02100103024804F201F803024904F201F903E69588E69E9CE69982E99693EFBC9A02490201030248020103E6B0B8E7B69A02100103E38193E381AEE69588E69E9CE381AFE4BB96E381AEE382B5E383A2E383B3E7B3BBE382A2E382AFE382B7E383A7E383B3E38292E5AE9FE8A18CE38199E3828BE381A8E8A7A3E999A4E38195E3828CE3828BE3808202100103FF0103FF01");
let hexArray = [];
let hexClass = [0, 0];
for (let idx = 0; idx <= hexString.length - 2; idx += 2) {
  const hex = hexString.slice(idx, idx + 2);
  if (
    hex === "02" &&
    hexString.slice(idx - 2, idx) !== "FF" &&
    hexString.slice(idx - 4, idx - 2) !== "02"
  )
    hexClass = [(hexClass[0] += 1), 0];
  if (hex === "FF") hexClass[1]++;
  if (hex === "03" && hexString.slice(idx - 2, idx) !== "FF") {
    let locked = 0;
    hexArray.forEach((arr) => {
      if (arr[0] > locked && !arr[3]) locked = arr[0];
    });
    hexArray.forEach((arr) => {
      if (arr[0] === locked) arr[3] = true;
    });
    hexClass = [(hexClass[0] -= 1), 0];
    hexArray.forEach((arr) => {
      if (arr[0] === hexClass[0] && arr[1] > hexClass[1]) hexClass[1] = arr[1];
    });
  }
  hexArray.forEach((arr) => {
    if (!arr[3]) {
      if (arr[0] < hexClass[0]) arr[2] += hex;
      if (arr[0] === hexClass[0] && arr[1] === 0) arr[2] += hex;
      else if (arr[0] === hexClass[0] && arr[1] === hexClass[1]) arr[2] += hex;
    }
  });
  if (
    (hex === "02" &&
      hexString.slice(idx - 2, idx) !== "FF" &&
      hexString.slice(idx - 4, idx - 2) !== "02") ||
    hex === "FF"
  )
    hexArray.push([...hexClass, hex]);
}
hexArray.forEach((item) => {
  let type = item[2].slice(0, 2);
  let newItem = item[2].split("");
  const len10 = item[2].length / 2;
  if (type === "03") {
    const len16 = (len10 - 2).toString(16).padStart(2, "0").toUpperCase();
    newItem[4] = len16.substring(0, 1);
    newItem[5] = len16.substring(1, 2);
  }
  if (type === "FF") {
    const len16 = (len10 - 1).toString(16).padStart(2, "0").toUpperCase();
    newItem[2] = len16.substring(0, 1);
    newItem[3] = len16.substring(1, 2);
  }
  newItem = newItem.join("");
  if (newItem !== item[2]) {
    console.log(len10);
    console.log(len10 - 2);
    console.log((len10 - 2).toString(16).padStart(2, "0").toUpperCase());
    console.log(newItem, "|", item[2]);
    console.log("==========");
  }
});
