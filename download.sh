#!/bin/bash
set -e
cd ~/mari-art-portfolio/images
UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
REF='https://www.behance.net/'

dl() {
  local dir=$1; shift
  local i=1
  for url in "$@"; do
    ext="${url##*.}"
    curl -sSL -A "$UA" -e "$REF" -o "$dir/${i}.${ext}" "$url" && echo "✓ $dir/$i.$ext"
    i=$((i+1))
  done
}

dl parking \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/bb6101236904545.68f60d6e070be.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/817999236904545.68f60d6e053cc.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/53a4bc236904545.68f60d6e06ab1.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/6f3fcb236904545.68f60d6e064d8.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/b63a29236904545.68f60d6e078f7.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/3119ca236904545.68f60d6e05d22.jpg

dl krolik-getman \
  https://mir-s3-cdn-cf.behance.net/project_modules/max_1200_webp/a8bed8235417057.68d67f437e8b1.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/cb3e6a235417057.68d67f437f15d.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/b83b5b235417057.68f60cd0ee47f.jpg

dl anna \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/8c675a232256993.6899002baf386.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/9d0e7e232256993.6899002bafb22.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/ec54f8232256993.6899002baee52.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/d9aa4c232256993.6899002bb0086.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/da40c8232256993.6899002bae69f.jpg

dl denim \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/0e55da227626357.6843451269aed.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/314c27227626357.684345126a5c7.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/b033d4227626357.684345126aafa.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/9eae72227626357.684345126a08c.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/9f62eb227626357.684345126b07f.jpg

dl yana-leventseva \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/d1c145226108061.6828b3ce3b99e.jpeg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/53d72f226108061.6828b3ce3bf8e.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/0c2047226108061.6828b3ce3abbc.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/444977226108061.6828b3ce3b389.jpg

dl beach \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/c1c2c4225899547.6828b2f4a03d7.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/86ab21225899547.6828b2f50334c.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/ee2bfd225899547.6828b2f550f4f.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/849ca7225899547.6828b2f5aa254.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/13c4e9225899547.6828b2f6127fb.jpg

dl marmalade \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/f73974223772145.67fed895198ef.jpg

dl mechanical-people \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/42c203223772045.67fed7efb7355.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/a07e11223772045.67fed7efb6bc3.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/hd_webp/cb499e223772045.67fed7efb77ec.jpg

dl krolik-getman-2 \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/4973f9227122891.683a00ab82ff9.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/861f55227122891.683a00ab843b3.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/c14a77227122891.683a00ab839aa.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/e5f5a1227122891.683a00ab828c2.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/84d915227122891.683a0136007b6.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/7b9699227122891.683a00ab82138.jpg \
  https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/2102ca227122891.683a00ab84f52.jpg

echo "DONE"
