/* Chinese++ · 工程生成器
   把「中文 C++ 源码 + 构建配置」变成一份真正能编译的工程：
   每种类型都给完整的构建文件，下载解压后一条命令就能出产物。 */

import { 翻译 } from './lang.js';

/* ---------------- 配置规范化 ---------------- */
export function 规范化(配置) {
  const 应用名 = (配置.应用名 || '我的应用').trim();
  const 包名 = (配置.包名 || 'com.example.chineseplus').trim().toLowerCase();
  const 版本 = (配置.版本 || '1.0.0').trim();
  const 版本号 = Number(配置.版本号) || 1;
  const 最小SDK = Number(配置.最小SDK) || 24;
  const 目标SDK = Number(配置.目标SDK) || 34;
  const ABI = 配置.ABI || ['arm64-v8a'];
  return {
    应用名, 包名, 版本, 版本号, 最小SDK, 目标SDK, ABI,
    作者: (配置.作者 || 'Chinese++ Studio').trim(),
    描述: (配置.描述 || '用 Chinese++ 写成的原生应用').trim(),
    公司: (配置.公司 || '').trim(),
    // 签名是二进制 + 口令，原样透传，不做 trim 也不做默认值
    签名: 配置.签名 && 配置.签名.字节 ? 配置.签名 : null,
  };
}

/* ---------------- 路径与文件名 ---------------- */
const 安全 = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_');

/* 把用户的项目文件按扩展名分成源文件 / 头文件 / 其它（数据、说明等）。
   构建脚本只关心前两类，第三类原样放进工程里。 */
export function 分拣(文件们) {
  const 源 = [], 头 = [], 其它 = [];
  for (const f of 文件们) {
    if (/\.(c|cc|cpp|cxx)$/i.test(f.名)) 源.push(f);
    else if (/\.(h|hpp|hh|hxx)$/i.test(f.名)) 头.push(f);
    else 其它.push(f);
  }
  return { 源, 头, 其它 };
}

/* 源文件在构建脚本里的写法：不加引号。
   Make 里 "main.c" 会被当成带引号的文件名，直接报 No rule to make target；
   文件名在新建时就校验过（不许空格），所以这里不用兜引号。 */
const 引用 = (名) => 名;

/* 头文件所在目录去重（给 -I / target_include_directories 用） */
function 头目录(头们) {
  const 集 = new Set(['.']);
  for (const f of 头们) {
    const i = f.名.lastIndexOf('/');
    集.add(i < 0 ? '.' : f.名.slice(0, i));
  }
  return [...集];
}

/* ---------------- Android 工程 ---------------- */
/* 图标是 data URL（base64），zip 里必须是真 PNG 字节。
   直接把 data URL 字符串写进去，解出来是个文本文件，aapt2 会报图标损坏。 */
function 图标字节(图标) {
  if (!图标) return null;
  // 工作台里画出来的是 Uint8Array（canvas.toBlob），导入的文件也是字节
  if (图标 instanceof Uint8Array) return 图标.length ? 图标 : null;
  if (图标 instanceof ArrayBuffer) return 图标.byteLength ? new Uint8Array(图标) : null;
  const m = /^data:image\/[a-z+]+;base64,(.+)$/i.exec(String(图标));
  if (!m) return null;
  try {
    const bin = atob(m[1]);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}

function 安卓工程(文件们, 配置, 图标) {
  const { 源, 头, 其它 } = 分拣(文件们);
  const { 应用名, 包名, 版本, 版本号, 最小SDK, 目标SDK, ABI, 作者, 描述 } = 配置;
  const 路径 = 包名.replace(/\./g, '/');
  const 文件 = [];

  文件.push(['settings.gradle', `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${安全(应用名)}"
include ':app'
`]);

  文件.push(['build.gradle', `// 顶层构建文件：只声明插件版本，具体配置在 app/build.gradle
plugins {
    id 'com.android.application' version '8.5.2' apply false
}
`]);

  文件.push(['gradle.properties', `org.gradle.jvmargs=-Xmx2048m
android.useAndroidX=true
android.nonTransitiveRClass=true
`]);

  文件.push(['app/build.gradle', `plugins {
    id 'com.android.application'
}

android {
    namespace '${包名}'
    compileSdk ${目标SDK}

    defaultConfig {
        applicationId "${包名}"
        minSdk ${最小SDK}
        targetSdk ${目标SDK}
        versionCode ${版本号}
        versionName "${版本}"

        // 只打你勾选的 ABI，包体小一半
        ndk {
            abiFilters ${ABI.map((a) => `'${a}'`).join(', ')}
        }

        externalNativeBuild {
            cmake {
                // C++17 + 开优化，原生代码才跑得动图形循环
                cppFlags '-std=c++17 -O2 -fno-exceptions -fno-rtti'
                arguments '-DANDROID_STL=c++_static'
            }
        }
    }

    externalNativeBuild {
        cmake {
            path 'src/main/cpp/CMakeLists.txt'
            version '3.22.1'
        }
    }

    // 自己签名：把 keystore 放到 app/ 下，这里填信息
    // 没配就用 debug 签名，能装能跑，但上架要换成自己的
    signingConfigs {
        release {
            if (project.hasProperty('CXX_KEYSTORE')) {
                storeFile file(project.property('CXX_KEYSTORE'))
                storePassword project.property('CXX_STORE_PASS')
                keyAlias project.property('CXX_KEY_ALIAS')
                keyPassword project.property('CXX_KEY_PASS')
            }
        }
    }

    buildTypes {
        release {
            minifyEnabled false
            shrinkResources false
            if (project.hasProperty('CXX_KEYSTORE')) {
                signingConfig signingConfigs.release
            }
        }
    }

    buildFeatures {
        buildConfig false
    }
}

// 产物名保持 AGP 默认（app-debug.apk / app-release.apk），
// 云端构建按 *.apk 收集，改名不是必须的。
`]);

  const 有图标 = !!图标字节(图标);
  文件.push(['app/src/main/AndroidManifest.xml', `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- 纯原生：只有一个 Activity，没有 WebView，没有脚本引擎 -->
    <application
        android:label="@string/app_name"
${有图标 ? '        android:icon="@mipmap/ic_launcher"\n' : ''}        android:hasCode="false"
        android:allowBackup="true"
        android:hardwareAccelerated="true">

        <activity
            android:name="android.app.NativeActivity"
            android:exported="true"
            android:configChanges="orientation|keyboardHidden|screenSize"
            android:theme="@android:style/Theme.NoTitleBar.Fullscreen">

            <meta-data android:name="android.app.lib_name" android:value="main" />

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`]);

  文件.push(['app/src/main/res/values/strings.xml', `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${应用名.replace(/[<>&]/g, '')}</string>
</resources>
`]);

  文件.push(['app/src/main/cpp/CMakeLists.txt', `cmake_minimum_required(VERSION 3.22.1)
project(main LANGUAGES C CXX)

# NDK 自带的 native_app_glue：它提供 ANativeActivity_onCreate，
# 负责把系统回调转成 android_main。它不是预编译库，必须自己编进来——
# 少了这一步，.so 能编出来，但装到手机上点图标直接闪退。
add_library(native_app_glue STATIC
        \${ANDROID_NDK}/sources/android/native_app_glue/android_native_app_glue.c)
target_include_directories(native_app_glue PUBLIC
        \${ANDROID_NDK}/sources/android/native_app_glue)
target_link_libraries(native_app_glue android log)

# 原生入口是一个共享库，Android 直接加载它。
# 下面列出工程里的全部源文件：加文件时这里要同步（下载的工程里已经写好了）。
add_library(main SHARED
${源.map((f) => '        ' + f.名).join('\n')})

# 头文件搜索路径（含子目录），这样 #包含 "color.h" 不管放哪层都能找到
target_include_directories(main PRIVATE
${头目录(头).map((d) => '        \${CMAKE_CURRENT_SOURCE_DIR}/' + d).join('\n')})

target_compile_options(main PRIVATE -Wall -Wextra)
target_link_libraries(main
        native_app_glue
        android
        log
        EGL
        GLESv3
        m)
`]);

  for (const f of [...源, ...头, ...其它]) {
    文件.push(['app/src/main/cpp/' + f.名, f.代码]);
  }

  // 图标（真 PNG 字节，不是 data URL 文本）
  const 图 = 图标字节(图标);
  if (图) {
    for (const 目录 of ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi']) {
      文件.push([`app/src/main/res/${目录}/ic_launcher.png`, 图]);
    }
  }

  // 自定义签名：keystore 与口令随工程走，build.sh 自动读取。
  // 口令放 signing.properties 而不是命令行，是为了让云端自动构建也能签（没人能敲密码）。
  const 签 = 配置.签名;
  if (签 && 签.字节 && 签.字节.length) {
    文件.push(['app/release.jks', 签.字节]);
    文件.push(['signing.properties', `# Chinese++ 自动生成的签名配置（含口令，仓库务必保持私有）
CXX_STORE_PASS=${签.存储密码 || ''}
CXX_KEY_ALIAS=${签.别名 || ''}
CXX_KEY_PASS=${签.密钥密码 || 签.存储密码 || ''}
`]);
  }

  文件.push(['build.sh', `#!/usr/bin/env bash
# 一条命令出 APK。需要 JDK 17 + Android SDK + NDK。
set -e
cd "$(dirname "$0")"

if [ ! -f local.properties ] && [ -n "$ANDROID_HOME" ]; then
  echo "sdk.dir=$ANDROID_HOME" > local.properties
fi

# 工程里没带 gradle wrapper 的 jar（那是二进制），有 wrapper 用 wrapper，
# 没有就用系统装的 gradle——CI 和本机都按这个顺序找。
if [ -x ./gradlew ]; then
  GRADLE=./gradlew
elif command -v gradle >/dev/null 2>&1; then
  GRADLE=gradle
else
  echo "找不到 gradle：装一个（sdkman / apt / brew），或在本机执行 gradle wrapper 生成 ./gradlew" >&2
  exit 1
fi

# 用自己的签名（可选）：keystore 放 app/release.jks，口令放 signing.properties
# （Chinese++ 里配好签名后这两个文件会自动带上，云端自动构建也能签）
if [ -f signing.properties ]; then
  set -a
  . ./signing.properties
  set +a
fi

if [ -f app/release.jks ]; then
  $GRADLE assembleRelease \\
    -PCXX_KEYSTORE=release.jks \\
    -PCXX_STORE_PASS="$CXX_STORE_PASS" \\
    -PCXX_KEY_ALIAS="$CXX_KEY_ALIAS" \\
    -PCXX_KEY_PASS="$CXX_KEY_PASS"
else
  echo "没有 app/release.jks，用 debug 签名构建"
  $GRADLE assembleDebug
fi

find app/build/outputs/apk -name '*.apk' -exec ls -lh {} \\;
`]);

  文件.push(['README.md', `# ${应用名}

用 **Chinese++** 写的 Android 原生应用。纯 C++，NativeActivity 直接驱动 OpenGL ES 3.0，
没有 WebView、没有 Java 业务层、没有脚本解释器。

- 包名：\`${包名}\`
- 版本：${版本} (${版本号})
- minSdk ${最小SDK} / targetSdk ${目标SDK}
- ABI：${ABI.join(', ')}
- 作者：${作者}

## 签名

- 没配签名：\`build.sh\` 走 \`assembleDebug\`，debug 签名，能装能跑，不能上架。
- 配了签名：工程里有 \`app/release.jks\` + \`signing.properties\`，\`build.sh\` 自动改用
  \`assembleRelease\` 并带上 \`-PCXX_KEYSTORE\`。\`signing.properties\` 里有明文口令，
  **这个仓库必须保持私有**。

## 构建

\`\`\`bash
# 1. 装 JDK 17、Android SDK、NDK r26
# 2. 设置环境变量
export ANDROID_HOME=$HOME/Android/Sdk
export CXX_STORE_PASS=你的密码 CXX_KEY_ALIAS=你的别名 CXX_KEY_PASS=你的密码

# 3. 出包
./build.sh
\`\`\`

产物在 \`app/build/outputs/apk/\`。

## 自己签名

\`\`\`bash
keytool -genkeypair -v -keystore app/release.jks -alias ${安全(应用名)} \\
  -keyalg RSA -keysize 2048 -validity 10000
\`\`\`

然后 \`./build.sh\` 会自动用这个 keystore 签 release 包。

## 改图标

替换 \`app/src/main/res/mipmap-*/ic_launcher.png\`，五种密度都要换。
`]);

  return 文件;
}

/* ---------------- Linux ELF ---------------- */
function ELF工程(文件们, 配置) {
  const { 源, 头, 其它 } = 分拣(文件们);
  const 用Cpp = 源.some((f) => /\.(cpp|cc|cxx)$/i.test(f.名));
  const 源列 = 源.map((f) => 引用(f.名)).join(' ');
  const 包含 = 头目录(头).map((d) => `-I${d}`).join(' ');
  // 编译命令必须写成 $(CC) $(CFLAGS) 两个独立变量：
  // 写成 $(CC $(CFLAGS)) 会被 make 当成函数调用，报 "No such file or directory"。
  const 编译器 = 用Cpp ? '$(CXX) $(CXXFLAGS)' : '$(CC) $(CFLAGS)';
  return [
    ...源.map((f) => [f.名, f.代码]),
    ...头.map((f) => [f.名, f.代码]),
    ...其它.map((f) => [f.名, f.代码]),
    ['Makefile', `# Chinese++ · Linux 可执行文件（多文件工程）
${用Cpp ? 'CXX     ?= g++\nCXXFLAGS ?= -O2 -Wall -Wextra -std=c++17' : 'CC      ?= gcc\nCFLAGS  ?= -O2 -Wall -Wextra -std=c11'}
LDFLAGS ?= -lm
TARGET  := app
SRC     := ${源列}
INC     := ${包含}

all: $(TARGET)

$(TARGET): $(SRC)
	${编译器} $(INC) -o $@ $(SRC) $(LDFLAGS)

# 静态链接版本：扔到任何 Linux 上都能跑，不依赖 glibc 版本
static: $(SRC)
	${编译器} $(INC) -static -o $(TARGET)-static $(SRC) $(LDFLAGS)

run: $(TARGET)
	./$(TARGET)

clean:
	rm -f $(TARGET) $(TARGET)-static

.PHONY: all static run clean
`],
    ['build.sh', `#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
make clean >/dev/null 2>&1 || true
make
file app
./app "$@"
`],
    ['README.md', `# ${配置.应用名}

Chinese++ 生成的 Linux 原生可执行文件工程。

\`\`\`bash
make          # 动态链接版
make static   # 静态链接版（换机器也能跑）
./app
\`\`\`
`],
  ];
}

/* ---------------- Linux 动态库 ---------------- */
function SO工程(文件们, 配置) {
  const { 源, 头, 其它 } = 分拣(文件们);
  const 源列 = 源.map((f) => 引用(f.名)).join(' ');
  const 包含 = 头目录(头).map((d) => `-I${d}`).join(' ');
  return [
    ...源.map((f) => [f.名, f.代码]),
    ...头.map((f) => [f.名, f.代码]),
    ...其它.map((f) => [f.名, f.代码]),
    ['Makefile', `# Chinese++ · Linux 共享库（多文件工程）
# 注意用 g++ 而不是 gcc：extern "C" 是 C++ 语法，源文件也要是 .cpp
CXX     ?= g++
CXXFLAGS ?= -O2 -Wall -Wextra -std=c++17 -fPIC
TARGET  := libapp.so
SRC     := ${源列}
INC     := ${包含}

all: $(TARGET)

$(TARGET): $(SRC)
	$(CXX) $(CXXFLAGS) $(INC) -shared -o $@ $(SRC)

# 看看导出了哪些符号（应该能看到 相加 / 反转 / 版本）
symbols: $(TARGET)
	nm -D --defined-only $(TARGET)

clean:
	rm -f $(TARGET)

.PHONY: all symbols clean
`],
    ['test.py', `# 用 Python 直接调这个 .so，验证导出符号能用
import ctypes, os

库 = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'libapp.so'))

库.相加.restype = ctypes.c_long
库.相加.argtypes = [ctypes.c_long, ctypes.c_long]
print('相加(3, 7) =', 库.相加(3, 7))

库.反转.argtypes = [ctypes.c_char_p]
buf = ctypes.create_string_buffer(b'chinese++')
库.反转(buf)
print('反转 =', buf.value.decode())

库.版本.restype = ctypes.c_char_p
print('版本 =', 库.版本().decode())
`],
    ['README.md', `# ${配置.应用名}（动态库）

\`\`\`bash
make            # 出 libapp.so
make symbols    # 看导出符号
python3 test.py # 用 ctypes 验证
\`\`\`

导出符号必须是 \`extern "C"\`，否则 C++ 会做名字修饰，外部找不到。
`],
  ];
}

/* ---------------- Windows EXE ---------------- */
function EXE工程(文件们, 配置) {
  const { 源, 头, 其它 } = 分拣(文件们);
  const 源列 = 源.map((f) => 引用(f.名)).join(' ');
  const 包含 = 头目录(头).map((d) => `-I${d}`).join(' ');
  const 主 = 源[0] ? 源[0].名 : 'main.c';
  return [
    ...源.map((f) => [f.名, f.代码]),
    ...头.map((f) => [f.名, f.代码]),
    ...其它.map((f) => [f.名, f.代码]),
    ['Makefile', `# Chinese++ · Windows 可执行文件（多文件工程）
# 默认在 Linux 上用 MinGW 交叉编译；在 Windows 上改成 make CROSS=
CROSS ?= x86_64-w64-mingw32-
CC    := $(CROSS)gcc
CFLAGS ?= -O2 -Wall -Wextra -std=c11
TARGET := app.exe
SRC    := ${源列}
INC    := ${包含}

all: $(TARGET)

$(TARGET): $(SRC)
	$(CC) $(CFLAGS) $(INC) -o $@ $(SRC) -static -static-libgcc

clean:
	rm -f $(TARGET)

.PHONY: all clean
`],
    ['build.bat', `@echo off
REM 在 Windows 上用 MSVC 或 MinGW 直接编译
where gcc >nul 2>nul
if %errorlevel%==0 (
    gcc -O2 -o app.exe ${源列}
) else (
    cl /O2 ${源列} /Fe:app.exe
)
app.exe
`],
    ['README.md', `# ${配置.应用名}（Windows）

Linux 上交叉编译：
\`\`\`bash
sudo apt install mingw-w64
make
\`\`\`

Windows 上直接双击 \`build.bat\`。
`],
  ];
}

/* ---------------- 控制台 ---------------- */
function 控制台工程(文件们, 配置) {
  const { 源, 头, 其它 } = 分拣(文件们);
  const 用Cpp = 源.some((f) => /\.(cpp|cc|cxx)$/i.test(f.名));
  const 源列 = 源.map((f) => 引用(f.名)).join(' ');
  const 包含 = 头目录(头).map((d) => `-I${d}`).join(' ');
  return [
    ...源.map((f) => [f.名, f.代码]),
    ...头.map((f) => [f.名, f.代码]),
    ...其它.map((f) => [f.名, f.代码]),
    ['Makefile', `# Chinese++ · 纯控制台程序（任何平台都能编，支持多文件）
${用Cpp ? 'CC     ?= c++\nCFLAGS ?= -O2 -Wall -Wextra -std=c++17' : 'CC     ?= cc\nCFLAGS ?= -O2 -Wall -Wextra -std=c11'}
TARGET := app
SRC    := ${源列}
INC    := ${包含}

all: $(TARGET)
$(TARGET): $(SRC)
	$(CC) $(CFLAGS) $(INC) -o $@ $(SRC) -lm

run: $(TARGET)
	./$(TARGET)

clean:
	rm -f $(TARGET)
.PHONY: all run clean
`],
    ['README.md', `# ${配置.应用名}

\`\`\`bash
make && ./app
\`\`\`
`],
  ];
}

/* ---------------- 内核模块 ---------------- */
function 内核工程(文件们, 配置) {
  const { 源, 头, 其它 } = 分拣(文件们);
  const 主 = 源[0] || { 名: 'hello.c' };
  const 模块名 = 主.名.replace(/^.*\//, '').replace(/\.[^.]+$/, '');
  const 多文件 = 源.length > 1;
  return [
    ...源.map((f) => [f.名, f.代码]),
    ...头.map((f) => [f.名, f.代码]),
    ...其它.map((f) => [f.名, f.代码]),
    ['Makefile', `# Chinese++ · Linux 内核模块（支持多文件）
obj-m += ${模块名}.o
${多文件 ? `${模块名}-y := ${源.map((f) => f.名.replace(/^.*\//, '').replace(/\.c$/, '.o')).join(' ')}\n` : ''}
KDIR ?= /lib/modules/$(shell uname -r)/build
PWD  := $(shell pwd)

all:
	$(MAKE) -C $(KDIR) M=$(PWD) modules

load:
	sudo insmod ${模块名}.ko
	dmesg | tail -5

unload:
	sudo rmmod ${模块名} || true

clean:
	$(MAKE) -C $(KDIR) M=$(PWD) clean

.PHONY: all load unload clean
`],
    ['README.md', `# ${配置.应用名}（内核模块）

\`\`\`bash
sudo apt install linux-headers-$(uname -r)
make        # 出 hello.ko
make load   # insmod + dmesg
make unload
\`\`\`

内核模块跑在内核态，写错会直接 panic。先在虚拟机里试。
`],
  ];
}

/* ---------------- 通用 C++ 工程（CMake） ---------------- */
function 通用工程(文件们, 配置) {
  const { 源, 头, 其它 } = 分拣(文件们);
  const 用Cpp = 源.some((f) => /\.(cpp|cc|cxx)$/i.test(f.名));
  return [
    ...源.map((f) => [f.名, f.代码]),
    ...头.map((f) => [f.名, f.代码]),
    ...其它.map((f) => [f.名, f.代码]),
    ['CMakeLists.txt', `cmake_minimum_required(VERSION 3.16)
project(${安全(配置.应用名).replace(/\s+/g, '_')} LANGUAGES ${用Cpp ? 'C CXX' : 'C'})

${用Cpp ? 'set(CMAKE_CXX_STANDARD 17)\nset(CMAKE_CXX_STANDARD_REQUIRED ON)\n' : ''}
# 自动收集所有源文件：以后加文件不用改这里
# 只收根目录和 src/ 下的源文件：GLOB_RECURSE 会把 build/ 里的
# CMake 探测文件也收进来（那些文件里有 main），链接会撞符号。
# 变量名必须是 ASCII：CMake 的变量名不认中文，写成中文会直接语法错误
file(GLOB ROOT_SRCS CONFIGURE_DEPENDS *.c *.cc *.cpp *.cxx)
file(GLOB_RECURSE SRC_SRCS CONFIGURE_DEPENDS src/*.c src/*.cc src/*.cpp src/*.cxx)
file(GLOB ROOT_HDRS CONFIGURE_DEPENDS *.h *.hpp *.hh)
file(GLOB_RECURSE INC_HDRS CONFIGURE_DEPENDS include/*.h include/*.hpp)
set(SRCS \${ROOT_SRCS} \${SRC_SRCS})
set(HDRS \${ROOT_HDRS} \${INC_HDRS})

add_executable(app \${SRCS} \${HDRS})
target_include_directories(app PRIVATE
        \${CMAKE_CURRENT_SOURCE_DIR}
        \${CMAKE_CURRENT_SOURCE_DIR}/include
        \${CMAKE_CURRENT_SOURCE_DIR}/src)
target_link_libraries(app m)
`],
    ['build.sh', `#!/usr/bin/env bash
# 一条命令出产物：cmake 配置 + 构建，产物在 build/app
set -e
cd "$(dirname "$0")"
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
ls -lh build/app 2>/dev/null || ls -lh build/app.exe 2>/dev/null || true
`],
    ['README.md', `# ${配置.应用名}（通用 C++ 工程）

目录约定：\`include/\` 放头文件，\`src/\` 放实现，入口是根目录的 main。

\`\`\`bash
./build.sh
# 或者手动
cmake -B build && cmake --build build -j
./build/app
\`\`\`

CMakeLists 用 GLOB 收集源文件，新加文件不用改构建脚本。
`],
  ];
}

/* ---------------- 自定义工程（原样导出） ---------------- */
function 自定义工程(文件们, 配置) {
  return [
    ...文件们.map((f) => [f.名, f.代码]),
    ['README.md', `# ${配置.应用名}（自定义工程）

这份工程的文件结构完全由你决定，Chinese++ 只做两件事：
把中文关键字翻译成标准 C/C++，然后原样打包。

- 文件数：${文件们.length}
- 导出时间：${new Date().toISOString().slice(0, 19).replace('T', ' ')}

## 自己定构建方式

\`\`\`bash
gcc -O2 -o app main.c        # 单文件 C
g++ -O2 -o app main.cpp      # 单文件 C++
g++ -O2 -o app *.cpp         # 多文件
\`\`\`

想换成带构建脚本的工程，把「工程类型」改成 Linux / Windows / 安卓 / 通用 再打包。
`],
  ];
}


/* ---------------- 云端构建工作流 ----------------
   这份 workflow 会被塞进每个导出的工程里。作用只有一个：
   让「打包」按钮能出真产物——浏览器里没有 gcc / NDK / Gradle，
   真正的编译必须在有工具链的机器上跑，GitHub Actions 免费给 2000 分钟/月。

   逻辑是「按文件探测」而不是「按类型判断」：有 build.gradle 就当安卓工程，
   有 Makefile 就 make，有 CMakeLists 就 cmake。这样加类型不用改这里。 */
const 云端工作流 = `name: cxx-build
on:
  workflow_dispatch:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-java@v4
        if: \${{ hashFiles('build.gradle') != '' }}
        with:
          distribution: temurin
          java-version: '17'

      - name: 装 Android SDK / NDK
        if: \${{ hashFiles('build.gradle') != '' }}
        run: |
          yes | "\$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses > /dev/null || true
          "\$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" \\
            "platforms;android-34" "build-tools;34.0.0" \\
            "ndk;26.1.10909125" "cmake;3.22.1" > /dev/null

      - name: 装交叉编译工具（Windows EXE 用）
        run: sudo apt-get update -qq && sudo apt-get install -y -qq gcc-mingw-w64-x86-64

      - name: 编译
        run: |
          set -e
          chmod +x build.sh 2>/dev/null || true
          if [ -f build.gradle ]; then bash build.sh
          elif [ -f build.sh ]; then bash build.sh
          elif [ -f Makefile ]; then make -j
          elif [ -f CMakeLists.txt ]; then cmake -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build -j
          else echo "工程里没有 build.sh / Makefile / CMakeLists.txt，无法编译" >&2; exit 1
          fi

      - name: 收集产物
        run: |
          mkdir -p dist
          find . -maxdepth 7 \\
            \\( -name '*.apk' -o -name '*.exe' -o -name '*.so' -o -name '*.ko' \\) \\
            -not -path './dist/*' -exec cp {} dist/ \\; || true
          for f in app build/app; do [ -f "\$f" ] && cp "\$f" dist/ || true; done
          ls -lh dist || true

      - uses: actions/upload-artifact@v4
        with:
          name: build
          path: dist/
          if-no-files-found: error
`;

/* ---------------- 统一入口 ----------------
   输入是「多文件项目」，输出是「一份能直接构建的工程」。
   所有源文件都会先过一遍翻译（中文关键字 → 标准 C/C++），
   构建脚本里的源文件列表按实际文件生成，不会漏文件。 */
export function 生成工程(类型, 文件们, 原始配置, 图标) {
  const 配置 = 规范化(原始配置);
  let 替换数 = 0;
  const 译后 = 文件们.map((f) => {
    const r = 翻译(f.代码 || '');
    替换数 += r.替换数;
    return { 名: f.名, 代码: r.代码 };
  });
  let 文件;

  switch (类型) {
    case 'android-cpp': 文件 = 安卓工程(译后, 配置, 图标); break;
    case 'linux-elf': 文件 = ELF工程(译后, 配置); break;
    case 'linux-so': 文件 = SO工程(译后, 配置); break;
    case 'win-exe': 文件 = EXE工程(译后, 配置); break;
    case 'console-c': 文件 = 控制台工程(译后, 配置); break;
    case 'kernel-module': 文件 = 内核工程(译后, 配置); break;
    case 'generic-cpp': 文件 = 通用工程(译后, 配置); break;
    case 'custom': 文件 = 自定义工程(译后, 配置); break;
    default: throw new Error(`未知的工程类型：${类型}`);
  }
  // 统一在 README 里说明解压坑：Linux 的 unzip 默认不认 ZIP 的 UTF-8 文件名标记，
  // 中文文件名会变乱码，Makefile 里写的路径就找不到文件了。
  if (!文件.some(([名]) => 名 === '.github/workflows/cxx-build.yml')) {
    文件.push(['.github/workflows/cxx-build.yml', 云端工作流]);
  }

  const 说明 = 文件.findIndex(([名]) => 名 === 'README.md');
  if (说明 >= 0) {
    文件[说明][1] += `
## 解压提示

Linux 自带的 \`unzip\` 默认按本地编码解释文件名，遇到中文文件名会变成乱码，
Makefile 里的路径就找不到文件。改用下面任一种方式解压：

\`\`\`bash
unzip -O UTF-8 包名.zip     # Info-ZIP 加 -O 参数
\`\`\`

或者用 7-Zip、macOS 归档工具、Windows 资源管理器——它们都认 UTF-8 标记。
`;
  }
  return { 文件, 配置, 翻译数: 替换数 };
}

/* ---------------- ZIP 打包 ---------------- */
async function 压缩(数据) {
  if (typeof CompressionStream === 'undefined') return { 数据, 压缩: false };
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  w.write(数据);
  w.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return { 数据: new Uint8Array(buf), 压缩: true };
}

const CRC表 = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(d) {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = CRC表[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export async function 打包ZIP(文件列表) {
  const 编码 = new TextEncoder();
  const 条目 = [];
  let 偏移 = 0;
  const 块 = [];

  for (const [名, 内容] of 文件列表) {
    const 数据 = typeof 内容 === 'string' ? 编码.encode(内容) : 内容;
    const 名数据 = 编码.encode(名);
    const { 数据: 压缩后, 压缩: 是压缩 } = await 压缩(数据);
    const crc = crc32(数据);

    const 头 = new Uint8Array(30 + 名数据.length);
    const dv = new DataView(头.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);       // UTF-8 文件名
    dv.setUint16(8, 是压缩 ? 8 : 0, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0x21, true);        // 1980-01-01
    dv.setUint32(14, crc, true);
    dv.setUint32(18, 压缩后.length, true);
    dv.setUint32(22, 数据.length, true);
    dv.setUint16(26, 名数据.length, true);
    dv.setUint16(28, 0, true);
    头.set(名数据, 30);

    条目.push({ 名数据, crc, 压缩长: 压缩后.length, 原长: 数据.length, 偏移, 压缩: 是压缩 });
    块.push(头, 压缩后);
    偏移 += 头.length + 压缩后.length;
  }

  const 中央 = [];
  for (const e of 条目) {
    const 头 = new Uint8Array(46 + e.名数据.length);
    const dv = new DataView(头.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint16(8, 0x0800, true);
    dv.setUint16(10, e.压缩 ? 8 : 0, true);
    dv.setUint16(12, 0, true);
    dv.setUint16(14, 0x21, true);
    dv.setUint32(16, e.crc, true);
    dv.setUint32(20, e.压缩长, true);
    dv.setUint32(24, e.原长, true);
    dv.setUint16(28, e.名数据.length, true);
    dv.setUint32(42, e.偏移, true);
    头.set(e.名数据, 46);
    中央.push(头);
  }

  const 中央大小 = 中央.reduce((a, b) => a + b.length, 0);
  const 结束 = new Uint8Array(22);
  const dv = new DataView(结束.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(8, 条目.length, true);
  dv.setUint16(10, 条目.length, true);
  dv.setUint32(12, 中央大小, true);
  dv.setUint32(16, 偏移, true);

  const 全部 = [...块, ...中央, 结束];
  const 总长 = 全部.reduce((a, b) => a + b.length, 0);
  const 出 = new Uint8Array(总长);
  let p = 0;
  for (const b of 全部) { 出.set(b, p); p += b.length; }
  return 出;
}
