<template>
  <div ref="networkRoot" class="page-view network-page">
    <PageHeader
      eyebrow="NETWORK"
      title="一键配网"
      description="通过 USB ADB 或板卡调试串口，为刚烧录的板卡配置有线 DHCP 或 Wi-Fi 网络。两种通道都在板端执行同一套 NetworkManager（nmcli）逻辑，无需给板卡接屏幕。"
    >
      <template #actions>
        <el-button :loading="headerRefreshing" :disabled="operationBusy" @click="refreshActive">
          {{ refreshLabel }}
        </el-button>
        <el-button @click="navigate('devices')">设备连接</el-button>
      </template>
    </PageHeader>

    <section class="rp-card network-channel" aria-label="控制通道">
      <div class="network-channel__copy">
        <p class="rp-section-label">CONTROL CHANNEL</p>
        <h2>选择控制通道</h2>
        <p>
          ADB 已可用时直接使用 USB ADB；无屏板卡或 ADB 不可用时，改用调试串口登录板卡。
        </p>
      </div>
      <el-radio-group
        v-model="activeTransport"
        class="network-channel__switch"
        :disabled="operationBusy"
        @change="onTransportChange"
      >
        <el-radio-button value="adb">USB ADB</el-radio-button>
        <el-radio-button value="serial">串口控制台</el-radio-button>
      </el-radio-group>
    </section>

    <div
      v-if="!isSerialMode && scanFailure"
      class="rp-notice rp-notice--danger network-scan-error"
      role="alert"
    >
      <AppIcon class="rp-notice__icon" name="alert" :size="16" />
      <div class="network-scan-error__body">
        <strong>ADB 尚不可用</strong>
        <span>{{ scanFailure }}</span>
      </div>
      <el-button text @click="navigate('env')">环境诊断</el-button>
    </div>

    <section
      class="rp-card network-target"
      aria-labelledby="network-target-title"
      :aria-busy="scanning || statusLoading || serialConnecting || serialPortsLoading"
    >
      <div class="network-target__head">
        <div class="network-target__main">
          <span class="network-target__icon">
            <AppIcon :name="isSerialMode ? 'terminal' : 'plug'" :size="22" />
          </span>
          <div class="network-target__copy">
            <p class="rp-section-label">{{ isSerialMode ? 'SERIAL CONSOLE' : 'USB ADB TARGET' }}</p>
            <div class="network-target__title-row">
              <h2 id="network-target-title">{{ channelTitle }}</h2>
              <span v-if="channelReady" class="rp-pill rp-pill--success">
                <span class="rp-dot"></span>
                {{ isSerialMode ? '串口已连接' : 'USB ADB' }}
              </span>
              <span v-else class="rp-pill" :class="{ 'rp-pill--warning': channelWarning }">
                <span class="rp-dot" :class="{ 'rp-dot--pulse': channelBusy }"></span>
                {{ channelStateLabel }}
              </span>
            </div>
            <p class="network-target__meta">{{ channelMeta }}</p>
          </div>
        </div>

        <div
          v-if="!isSerialMode && (readyUsbDevices.length > 1 || statusLoading || scanning)"
          class="network-target__controls"
        >
          <el-select
            v-if="readyUsbDevices.length > 1"
            v-model="targetSerial"
            class="network-target__select"
            placeholder="选择目标板卡"
            aria-label="选择 USB 目标板卡"
            :disabled="operationBusy"
            @change="handleTargetChange"
          >
            <el-option
              v-for="device in readyUsbDevices"
              :key="device.serial"
              :label="`${device.description} · ${device.serial}`"
              :value="device.serial"
            />
          </el-select>
          <span v-else-if="scanning" class="network-target__single">正在扫描 USB 设备…</span>
          <span v-else-if="readyUsbDevices.length === 1" class="network-target__single">
            自动选择唯一的 USB 板卡
          </span>
        </div>
      </div>

      <form
        v-if="isSerialMode && !serialSession"
        class="serial-form"
        novalidate
        @submit.prevent="connectSerial"
      >
        <div
          v-if="serialErrorSummary"
          ref="serialErrorSummary"
          class="network-form-error"
          role="alert"
          tabindex="-1"
        >
          <div class="network-form-error__title">{{ serialErrorSummary }}</div>
        </div>
        <div
          v-if="serialError"
          class="rp-notice rp-notice--danger network-serial-error"
          role="alert"
        >
          <AppIcon class="rp-notice__icon" name="alert" :size="15" />
          <span>{{ serialError }}</span>
        </div>
        <div
          v-if="serialPortsError"
          class="rp-notice rp-notice--warning network-serial-error"
          role="alert"
        >
          <AppIcon class="rp-notice__icon" name="alert" :size="15" />
          <span>{{ serialPortsError }}</span>
        </div>

        <div class="serial-form__grid">
          <div class="network-field">
            <label class="field-label" for="serial-port">调试串口</label>
            <div class="serial-port-control">
              <el-select
                id="serial-port"
                v-model="serialPort"
                class="network-select"
                placeholder="请选择调试串口"
                :disabled="serialConnecting"
                :aria-invalid="serialPortError ? 'true' : 'false'"
                aria-describedby="serial-port-hint serial-port-error"
              >
                <el-option
                  v-for="port in serialPorts"
                  :key="port.path"
                  :label="serialPortLabel(port)"
                  :value="port.path"
                />
              </el-select>
              <el-button
                class="network-small-button"
                :loading="serialPortsLoading"
                :disabled="serialConnecting"
                @click="loadSerialPorts"
              >
                刷新
              </el-button>
            </div>
            <span id="serial-port-hint" class="field-hint">
              插入板卡调试串口后点击“刷新”；USB 转串口设备会排在蓝牙串口之前。
            </span>
            <span v-if="serialPortError" id="serial-port-error" class="field-error">
              {{ serialPortError }}
            </span>
          </div>

          <div class="network-field">
            <label class="field-label" for="serial-baud">起始波特率</label>
            <el-select
              id="serial-baud"
              v-model="serialBaudRate"
              class="network-select serial-baud-select"
              :disabled="serialConnecting"
            >
              <el-option
                v-for="baud in serialBaudOptions"
                :key="baud"
                :label="`${baud} bps`"
                :value="baud"
              />
            </el-select>
            <el-checkbox
              v-model="serialAutoBaud"
              class="network-checkbox"
              :disabled="serialConnecting"
            >
              自动轮询波特率
            </el-checkbox>
            <span class="field-hint">
              RDK X5 调试口为 115200 8N1，RDK X5 Module 为 921600 8N1。开启轮询后会从所选值开始依次尝试。
            </span>
          </div>

          <div class="network-field">
            <label class="field-label" for="serial-username">登录用户名</label>
            <el-input
              id="serial-username"
              v-model="serialUsername"
              class="network-input"
              placeholder="root"
              clearable
              autocomplete="off"
              :disabled="serialConnecting"
              :aria-invalid="serialUsernameError ? 'true' : 'false'"
              aria-describedby="serial-username-hint serial-username-error"
            />
            <span id="serial-username-hint" class="field-hint">默认使用 root，可按镜像实际账号修改。</span>
            <span v-if="serialUsernameError" id="serial-username-error" class="field-error">
              {{ serialUsernameError }}
            </span>
          </div>

          <div class="network-field">
            <label class="field-label" for="serial-password">登录密码</label>
            <div class="password-control">
              <el-input
                id="serial-password"
                v-model="serialPassword"
                class="network-input"
                :type="showSerialPassword ? 'text' : 'password'"
                placeholder="输入串口登录密码"
                clearable
                autocomplete="off"
                :disabled="serialConnecting || serialPasswordless"
                :aria-invalid="serialPasswordError ? 'true' : 'false'"
                aria-describedby="serial-password-hint serial-password-error"
              />
              <button
                type="button"
                class="password-toggle"
                :aria-pressed="showSerialPassword"
                :aria-label="showSerialPassword ? '隐藏串口密码' : '显示串口密码'"
                @click="showSerialPassword = !showSerialPassword"
              >
                {{ showSerialPassword ? '隐藏' : '显示' }}
              </button>
            </div>
            <el-checkbox
              v-model="serialPasswordless"
              class="network-checkbox"
              :disabled="serialConnecting"
            >
              免密登录（不发送密码）
            </el-checkbox>
            <span id="serial-password-hint" class="field-hint">
              密码只用于本次串口登录，不写入本机日志；登录成功后清空。
            </span>
            <span v-if="serialPasswordError" id="serial-password-error" class="field-error">
              {{ serialPasswordError }}
            </span>
          </div>
        </div>

        <div class="network-actions">
          <el-button
            class="network-primary-button"
            type="primary"
            native-type="submit"
            :loading="serialConnecting"
            :disabled="serialConnectDisabled"
          >
            <AppIcon v-if="!serialConnecting" name="terminal" :size="15" />
            连接串口控制台
          </el-button>
        </div>
      </form>

      <div v-else-if="isSerialMode && serialSession" class="serial-session">
        <div>
          <span>串口</span>
          <strong>{{ serialSession.path }}</strong>
        </div>
        <div>
          <span>波特率</span>
          <strong>{{ serialSession.baudRate }} bps</strong>
        </div>
        <div>
          <span>登录账号</span>
          <strong>
            {{ serialSession.username }}{{ serialSession.passwordless ? '（免密）' : '' }}
          </strong>
        </div>
        <el-button :disabled="operationBusy" @click="disconnectSerial">断开串口</el-button>
      </div>

      <div v-if="hasChannel && networkStatus" class="network-target__content">
        <div class="network-facts">
          <div class="network-fact">
            <span>系统</span>
            <strong :title="networkStatus.os || ''">{{ networkStatus.os || '未知' }}</strong>
          </div>
          <div class="network-fact">
            <span>NetworkManager</span>
            <strong :title="networkStatus.nmcliVersion || ''">
              {{ networkStatus.nmcliVersion || '未检测到' }}
            </strong>
          </div>
          <div class="network-fact">
            <span>配置权限</span>
            <strong>{{ privilegeLabel }}</strong>
          </div>
        </div>

        <div v-if="networkStatus.warnings.length" class="network-advisories">
          <div v-for="warning in networkStatus.warnings" :key="warning" class="network-advisory">
            <AppIcon name="alert" :size="13" />
            <span>{{ warning }}</span>
          </div>
        </div>

        <div v-if="networkStatus.interfaces.length" class="network-interfaces">
          <div
            v-for="adapter in networkStatus.interfaces"
            :key="adapter.name"
            class="network-interface-row"
            :class="{ 'is-connected': adapter.connected }"
          >
            <span class="network-interface-icon">
              <AppIcon :name="interfaceTypeIcon(adapter.type)" :size="16" />
            </span>
            <div class="network-interface-copy">
              <strong>
                {{ adapter.name }}
                <span>{{ interfaceTypeLabel(adapter.type) }}</span>
                <span
                  v-if="isLikelyUsbDebugInterface(adapter)"
                  class="network-interface-tag"
                >
                  USB 调试网络
                </span>
              </strong>
              <small>
                {{ interfaceStateLabel(adapter.state) }}
                <template v-if="adapter.connection"> · {{ adapter.connection }}</template>
              </small>
            </div>
            <span class="network-interface-address">
              <template v-if="adapter.ipv4">{{ adapter.ipv4 }}</template>
              <template v-else>无 IPv4</template>
              <small v-if="adapter.gateway">网关 {{ adapter.gateway }}</small>
            </span>
          </div>
        </div>
        <p v-else-if="!networkStatus.error" class="network-target__empty-interfaces">
          未发现 NetworkManager 管理的以太网或无线网卡。
        </p>
      </div>

      <div v-if="!isSerialMode && pendingUsbDevices.length" class="network-target__pending">
        <AppIcon name="alert" :size="14" />
        <span>
          检测到 {{ pendingUsbDevices.length }} 台 USB 设备尚未就绪：
          <template v-for="(device, index) in pendingUsbDevices" :key="device.serial">
            {{ index ? '、' : '' }}{{ device.description || device.serial }}（{{
              formatDeviceState(device.state)
            }}）
          </template>
        </span>
      </div>
      <div v-if="!isSerialMode && networkAdbDevices.length" class="network-target__note">
        <AppIcon name="info" :size="14" />
        <span>
          检测到 {{ networkAdbDevices.length }} 台网络 ADB 设备。修改网络可能断开网络 ADB，因此本页的 ADB
          通道只接受 USB ADB 目标；串口通道不受影响。
        </span>
      </div>
      <div v-if="!isSerialMode && otherAdbDevices.length" class="network-target__note">
        <AppIcon name="info" :size="14" />
        <span>
          检测到 {{ otherAdbDevices.length }} 台非 USB、非网络的 ADB 设备（例如模拟器），一键配网只接受 USB
          ADB 目标。
        </span>
      </div>
    </section>

    <section
      v-if="hasChannel && statusLoading"
      class="rp-card network-loading-card"
      role="status"
      aria-live="polite"
    >
      <span class="network-spinner" aria-hidden="true"></span>
      <div>
        <strong>正在读取板卡网络能力…</strong>
        <p>检查 NetworkManager、网卡与当前 IPv4 地址。</p>
      </div>
    </section>

    <section
      v-else-if="hasChannel && statusProblem"
      class="rp-card network-blocked"
      role="alert"
    >
      <div class="network-blocked__icon"><AppIcon name="alert" :size="22" /></div>
      <div class="network-blocked__body">
        <p class="rp-section-label">NOT SUPPORTED YET</p>
        <h2>暂时无法配置网络</h2>
        <p class="network-blocked__message">{{ statusProblem }}</p>
        <p class="network-blocked__hint">
          本页通过 USB ADB 或调试串口调用板端 NetworkManager（nmcli）修改网络。请确认镜像已安装
          NetworkManager 和 iproute2；企业 802.1X 与 WEP 暂不支持。ADB 不可用时可切换到“串口控制台”。
        </p>
        <el-button
          :loading="headerRefreshing"
          :disabled="operationBusy"
          @click="refreshActive"
        >
          重新检测
        </el-button>
      </div>
    </section>

    <section v-else-if="hasChannel && networkStatus" class="rp-card network-config">
      <div class="network-config__head">
        <div>
          <p class="rp-section-label">NETWORK SETUP</p>
          <h2>选择联网方式</h2>
          <p>通过{{ channelName }}下发到当前板卡。一次只修改所选网卡，不会改动其它连接。</p>
        </div>
        <span class="rp-pill network-target-pill">{{ channelLabel }}</span>
      </div>

      <el-tabs v-model="activeTab" class="network-tabs">
        <el-tab-pane name="wifi">
          <template #label>
            <span class="network-tab-label">
              <AppIcon name="wifi" :size="14" />
              Wi-Fi
            </span>
          </template>

          <div class="network-pane">
            <div v-if="!wifiInterfaces.length" class="network-availability">
              <span class="network-availability__icon"><AppIcon name="wifi" :size="23" /></span>
              <h3>未检测到无线网卡</h3>
              <p>当前板卡没有 NetworkManager 管理的无线网卡。如果板卡支持有线网络，请切换到“有线网络”。</p>
            </div>

            <div v-else class="wifi-layout">
              <section class="wifi-scan-pane" aria-labelledby="wifi-scan-title">
                <header class="network-subhead">
                  <div>
                    <p class="rp-section-label">NEARBY</p>
                    <h3 id="wifi-scan-title">附近 Wi-Fi</h3>
                    <p v-if="wifiScanning" class="network-subhead__meta" aria-live="polite">
                      正在扫描附近的无线网络…
                    </p>
                    <p v-else-if="wifiScannedAt" class="network-subhead__meta">
                      扫描于 {{ formatRelative(wifiScannedAt) }} · {{ wifiNetworks.length }} 个网络
                    </p>
                    <p v-else class="network-subhead__meta">
                      选择网络后可填入 SSID，也可以手动输入隐藏网络。
                    </p>
                  </div>
                  <el-button
                    class="network-small-button"
                    :loading="wifiScanning"
                    :disabled="wifiScanDisabled"
                    @click="scanWifi"
                  >
                    <AppIcon v-if="!wifiScanning" name="refresh" :size="14" />
                    扫描
                  </el-button>
                </header>

                <div
                  v-if="wifiScanError"
                  class="rp-notice rp-notice--danger network-scan-pane__notice"
                  role="alert"
                >
                  <AppIcon class="rp-notice__icon" name="alert" :size="15" />
                  <span>{{ wifiScanError }}</span>
                </div>
                <div v-if="wifiScanWarnings.length" class="network-scan-pane__notes">
                  <div
                    v-for="warning in wifiScanWarnings"
                    :key="warning"
                    class="network-advisory"
                  >
                    <AppIcon name="alert" :size="12" />
                    <span>{{ warning }}</span>
                  </div>
                </div>
                <div
                  v-if="wifiScanning"
                  class="wifi-scan-progress"
                  role="status"
                  aria-live="polite"
                >
                  <span class="network-spinner network-spinner--small" aria-hidden="true"></span>
                  <span>正在扫描…</span>
                </div>

                <div
                  v-if="wifiNetworks.length"
                  class="wifi-list"
                  role="group"
                  aria-label="附近的 Wi-Fi 网络"
                >
                  <button
                    v-for="network in wifiNetworks"
                    :key="network.ssid"
                    type="button"
                    class="wifi-network-item"
                    :class="{
                      'is-selected': wifiSsid === network.ssid,
                      'is-unsupported': !network.connectionSupported,
                      'is-current': network.inUse
                    }"
                    :aria-pressed="wifiSsid === network.ssid"
                    :disabled="!network.connectionSupported || wifiFormLocked"
                    @click="selectWifiNetwork(network)"
                  >
                    <span class="wifi-signal" aria-hidden="true">
                      <i
                        v-for="bar in 4"
                        :key="bar"
                        :class="{ 'is-on': bar <= signalLevel(network.signal) }"
                      ></i>
                    </span>
                    <span class="wifi-network-item__copy">
                      <strong>{{ network.ssid }}</strong>
                      <small>
                        {{ network.security || '开放网络' }} · 信号 {{ network.signal }}%
                      </small>
                      <em v-if="!network.connectionSupported">
                        {{ network.unsupportedReason || '暂不支持' }}
                      </em>
                    </span>
                    <span class="wifi-network-item__side">
                      <span v-if="network.inUse" class="wifi-network-item__current">当前</span>
                      <AppIcon v-if="network.requiresPassword" name="lock" :size="12" />
                    </span>
                  </button>
                </div>
                <div v-else-if="!wifiScanning && !wifiScanError" class="wifi-scan-empty">
                  <p>还没有扫描结果。</p>
                  <span>点击“扫描”获取附近网络，也可以直接在右侧手动填写 SSID。</span>
                </div>
              </section>

              <form
                class="wifi-form"
                aria-labelledby="wifi-form-title"
                novalidate
                @submit.prevent="connectWifi"
              >
                <header class="network-subhead network-subhead--compact">
                  <div>
                    <p class="rp-section-label">CONNECT</p>
                    <h3 id="wifi-form-title">连接 Wi-Fi</h3>
                    <p class="network-subhead__meta">{{ wifiSecurityText }}</p>
                  </div>
                </header>

                <div
                  v-if="wifiErrorSummary"
                  ref="wifiErrorSummary"
                  class="network-form-error"
                  role="alert"
                  tabindex="-1"
                >
                  <div class="network-form-error__title">{{ wifiErrorSummary }}</div>
                  <div
                    v-if="wifiAdapterError || wifiSsidError || wifiPasswordError"
                    class="network-form-error__links"
                  >
                    <span>定位到</span>
                    <button
                      v-if="wifiAdapterError"
                      type="button"
                      class="network-error-link"
                      @click="focusWifiField('adapter')"
                    >
                      无线网卡
                    </button>
                    <button
                      v-if="wifiSsidError"
                      type="button"
                      class="network-error-link"
                      @click="focusWifiField('ssid')"
                    >
                      Wi-Fi 名称
                    </button>
                    <button
                      v-if="wifiPasswordError"
                      type="button"
                      class="network-error-link"
                      @click="focusWifiField('password')"
                    >
                      密码
                    </button>
                  </div>
                </div>

                <div class="network-field">
                  <label class="field-label" for="wifi-adapter">无线网卡</label>
                  <el-select
                    id="wifi-adapter"
                    ref="wifiAdapterSelect"
                    v-model="wifiInterface"
                    class="network-select"
                    placeholder="请选择无线网卡"
                    :disabled="wifiFormLocked"
                    :aria-invalid="wifiAdapterError ? 'true' : 'false'"
                    aria-describedby="wifi-adapter-hint wifi-adapter-error"
                    @change="onWifiInterfaceChange"
                  >
                    <el-option
                      v-for="adapter in wifiInterfaces"
                      :key="adapter.name"
                      :label="`${adapter.name} · ${interfaceStateLabel(adapter.state)}`"
                      :value="adapter.name"
                    />
                  </el-select>
                  <span id="wifi-adapter-hint" class="field-hint">
                    选择用于连接 Wi-Fi 的无线网卡。
                    {{ wifiInterfaces.length > 1 ? '检测到多个无线网卡，请确认目标。' : '' }}
                  </span>
                  <span
                    v-if="wifiAdapterError"
                    id="wifi-adapter-error"
                    class="field-error"
                    role="alert"
                  >
                    {{ wifiAdapterError }}
                  </span>
                </div>

                <div class="network-field">
                  <label class="field-label" for="wifi-ssid">Wi-Fi 名称（SSID）</label>
                  <el-input
                    id="wifi-ssid"
                    ref="wifiSsidInput"
                    v-model="wifiSsid"
                    class="network-input"
                    placeholder="选择上方网络，或手动输入 SSID"
                    clearable
                    :disabled="wifiFormLocked"
                    :aria-invalid="wifiSsidError ? 'true' : 'false'"
                    aria-describedby="wifi-ssid-hint wifi-ssid-error"
                    @input="onWifiSsidInput"
                    @clear="onWifiSsidInput"
                  >
                    <template #prefix><AppIcon name="wifi" :size="14" /></template>
                  </el-input>
                  <span id="wifi-ssid-hint" class="field-hint">
                    区分大小写；隐藏网络请直接输入完整名称并勾选下方选项。
                  </span>
                  <span v-if="wifiSsidError" id="wifi-ssid-error" class="field-error">
                    {{ wifiSsidError }}
                  </span>
                </div>

                <div class="network-field">
                  <label class="field-label" for="wifi-password">
                    密码
                    <span v-if="selectedWifiNetwork" class="field-label__meta">
                      {{ selectedWifiNetwork.security || '开放网络' }}
                    </span>
                  </label>
                  <div class="password-control">
                    <el-input
                      id="wifi-password"
                      ref="wifiPasswordInput"
                      v-model="wifiPassword"
                      class="network-input"
                      :type="showWifiPassword ? 'text' : 'password'"
                      placeholder="开放网络可留空"
                      clearable
                      autocomplete="off"
                      :disabled="wifiFormLocked"
                      :aria-invalid="wifiPasswordError ? 'true' : 'false'"
                      aria-describedby="wifi-password-hint wifi-password-error"
                      @input="onWifiPasswordInput"
                      @clear="onWifiPasswordInput"
                    >
                      <template #prefix><AppIcon name="lock" :size="14" /></template>
                    </el-input>
                    <button
                      type="button"
                      class="password-toggle"
                      :aria-pressed="showWifiPassword"
                      :aria-label="showWifiPassword ? '隐藏 Wi-Fi 密码' : '显示 Wi-Fi 密码'"
                      @click="showWifiPassword = !showWifiPassword"
                    >
                      {{ showWifiPassword ? '隐藏' : '显示' }}
                    </button>
                  </div>
                  <span id="wifi-password-hint" class="field-hint">{{ wifiPasswordHint }}</span>
                  <span v-if="wifiPasswordError" id="wifi-password-error" class="field-error">
                    {{ wifiPasswordError }}
                  </span>
                </div>

                <el-checkbox
                  v-model="wifiHidden"
                  class="network-checkbox"
                  :disabled="wifiFormLocked"
                  @change="onWifiHiddenChange"
                >
                  隐藏网络（不广播 SSID）
                </el-checkbox>

                <div
                  v-if="wifiResult"
                  class="network-result"
                  :class="wifiResult.ok ? 'is-success' : 'is-error'"
                  :role="wifiResult.ok ? 'status' : 'alert'"
                >
                  <span class="network-result__icon">
                    <AppIcon :name="wifiResult.ok ? 'check' : 'alert'" :size="16" />
                  </span>
                  <div class="network-result__body">
                    <strong>{{ wifiResult.ok ? '连接成功' : '连接未完成' }}</strong>
                    <span>{{ wifiResult.message }}</span>
                    <span v-if="wifiResult.ipv4" class="network-result__address">
                      IPv4 {{ wifiResult.ipv4 }}
                      <template v-if="wifiResult.gateway"> · 网关 {{ wifiResult.gateway }}</template>
                      <button
                        type="button"
                        class="network-result__copy"
                        @click="copyIp(wifiResult.ipv4)"
                      >
                        复制 IP
                      </button>
                    </span>
                  </div>
                </div>

                <div class="network-actions">
                  <el-button
                    class="network-primary-button"
                    type="primary"
                    native-type="submit"
                    :loading="wifiLoading"
                    :disabled="wifiConnectDisabled"
                  >
                    <AppIcon v-if="!wifiLoading" name="wifi" :size="15" />
                    一键连接 Wi-Fi
                  </el-button>
                </div>
                <p class="network-privacy">
                  <AppIcon name="shield" :size="13" />
                  密码仅用于本次下发，不会写入本机日志；板端 NetworkManager 会保存 Wi-Fi
                  配置以便重启后自动连接。
                </p>
              </form>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane name="wired">
          <template #label>
            <span class="network-tab-label">
              <AppIcon name="link" :size="14" />
              有线网络
            </span>
          </template>

          <div class="network-pane">
            <div v-if="!wiredInterfaces.length" class="network-availability">
              <span class="network-availability__icon"><AppIcon name="link" :size="23" /></span>
              <h3>未检测到有线网卡</h3>
              <p>当前板卡没有 NetworkManager 管理的以太网网卡。如果板卡支持 Wi-Fi，请切换到“Wi-Fi”。</p>
            </div>

            <form
              v-else
              class="wired-layout"
              aria-labelledby="wired-form-title"
              novalidate
              @submit.prevent="connectWired"
            >
              <section class="wired-interface-pane">
                <header class="network-subhead network-subhead--compact">
                  <div>
                    <p class="rp-section-label">ETHERNET</p>
                    <h3 id="wired-form-title">选择有线网卡</h3>
                    <p class="network-subhead__meta">
                      请选择连接外接网线的接口；用于 USB 调试的网络接口通常不应修改。
                    </p>
                  </div>
                </header>
                <div class="network-field">
                  <label class="field-label" for="wired-adapter">有线网卡</label>
                  <el-select
                    id="wired-adapter"
                    ref="wiredAdapterSelect"
                    v-model="wiredInterface"
                    class="network-select"
                    placeholder="请选择有线网卡"
                    :disabled="wiredFormLocked"
                    :aria-invalid="wiredAdapterError ? 'true' : 'false'"
                    aria-describedby="wired-adapter-hint wired-adapter-error"
                    @change="onWiredInterfaceChange"
                  >
                    <el-option
                      v-for="adapter in wiredInterfaces"
                      :key="adapter.name"
                      :label="wiredOptionLabel(adapter)"
                      :value="adapter.name"
                    />
                  </el-select>
                  <span id="wired-adapter-hint" class="field-hint">
                    {{ wiredSelectionHint }}
                  </span>
                  <span
                    v-if="wiredAdapterError"
                    id="wired-adapter-error"
                    class="field-error"
                    role="alert"
                  >
                    {{ wiredAdapterError }}
                  </span>
                </div>

                <div
                  v-if="usbDebugInterfaces.length"
                  class="network-advisory network-wired-warning"
                >
                  <AppIcon name="alert" :size="13" />
                  <span>
                    检测到可能用于 USB 调试的网络接口：{{ usbDebugNames }}。修改它可能导致 Studio
                    无法连接板卡，请确认后再操作。
                  </span>
                </div>

                <div v-if="selectedWiredAdapter" class="wired-adapter-summary">
                  <div>
                    <span>当前状态</span>
                    <strong>{{ interfaceStateLabel(selectedWiredAdapter.state) }}</strong>
                  </div>
                  <div>
                    <span>当前连接</span>
                    <strong>{{ selectedWiredAdapter.connection || '未连接' }}</strong>
                  </div>
                  <div>
                    <span>IPv4 地址</span>
                    <strong>{{ selectedWiredAdapter.ipv4 || '无' }}</strong>
                  </div>
                </div>
              </section>

              <section class="wired-action-pane">
                <div class="network-callout">
                  <div class="network-callout__icon"><AppIcon name="link" :size="20" /></div>
                  <div>
                    <h3>一键启用 DHCP</h3>
                    <p>
                      将创建或更新名为
                      <code>roboparty-ethernet-{{ wiredInterface || '网卡' }}</code>
                      的连接。
                    </p>
                    <ul>
                      <li>IPv4 自动从 DHCP 获取地址和网关</li>
                      <li>保存为自动连接，板卡重启后继续生效</li>
                      <li>不会改动其它网卡或其它连接配置</li>
                    </ul>
                  </div>
                </div>

                <div
                  v-if="wiredResult"
                  class="network-result"
                  :class="wiredResult.ok ? 'is-success' : 'is-error'"
                  :role="wiredResult.ok ? 'status' : 'alert'"
                >
                  <span class="network-result__icon">
                    <AppIcon :name="wiredResult.ok ? 'check' : 'alert'" :size="16" />
                  </span>
                  <div class="network-result__body">
                    <strong>{{ wiredResult.ok ? '连接成功' : '连接未完成' }}</strong>
                    <span>{{ wiredResult.message }}</span>
                    <span v-if="wiredResult.ipv4" class="network-result__address">
                      IPv4 {{ wiredResult.ipv4 }}
                      <template v-if="wiredResult.gateway"> · 网关 {{ wiredResult.gateway }}</template>
                      <button
                        type="button"
                        class="network-result__copy"
                        @click="copyIp(wiredResult.ipv4)"
                      >
                        复制 IP
                      </button>
                    </span>
                  </div>
                </div>

                <div class="network-actions">
                  <el-button
                    class="network-primary-button"
                    type="primary"
                    native-type="submit"
                    :loading="wiredLoading"
                    :disabled="wiredConnectDisabled"
                  >
                    <AppIcon v-if="!wiredLoading" name="link" :size="15" />
                    一键连接有线网络
                  </el-button>
                </div>
                <p class="network-privacy">
                  <AppIcon name="info" :size="13" />
                  执行前会确认所选网卡；配置失败时可在上方查看板端返回的原因。
                </p>
              </section>
            </form>
          </div>
        </el-tab-pane>
      </el-tabs>

      <div class="network-config__footnote">
        <AppIcon name="info" :size="14" />
        <p>
          需要板端 root 或免密 sudo。ADB 通道只使用 USB ADB，不使用网络 ADB；也可以改用调试串口。Wi-Fi
          密码只传给当前板卡，不写入本机日志。企业 802.1X、WEP 与静态 IP 配置暂不在本次一键配网范围内。
        </p>
      </div>
    </section>

    <section v-else class="rp-card network-guide" aria-labelledby="network-guide-title">
      <div class="network-guide__head">
        <p class="rp-section-label">GET STARTED</p>
        <h2 id="network-guide-title">三步连接板卡网络</h2>
        <p>
          一键配网支持 USB ADB 和调试串口。ADB 通道只使用 USB ADB，不使用已连网的网络 ADB；无屏板卡可以直接走串口。
          当前版本面向使用 NetworkManager（nmcli）的 Linux 镜像。
        </p>
      </div>
      <ol class="network-guide__steps">
        <li v-for="step in guideSteps" :key="step.title" class="network-guide__step">
          <div class="network-guide__step-head">
            <span class="network-guide__step-icon">
              <AppIcon :name="step.icon" :size="18" />
            </span>
            <span class="network-guide__step-index">STEP {{ step.number }}</span>
          </div>
          <h3>{{ step.title }}</h3>
          <p>{{ step.text }}</p>
        </li>
      </ol>
      <div class="network-guide__note">
        <AppIcon name="lock" :size="14" />
        <span>
          Wi-Fi 密码只发送到当前板卡，不写入本机日志；板端会按 NetworkManager
          的策略保存连接配置以便重启后自动连接。
        </span>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent, markRaw } from 'vue'
import { gsap } from 'gsap'
import {
  SERIAL_BAUD_OPTIONS,
  SERIAL_DEFAULT_BAUD,
  type AdbDevice,
  type AdbScanResult,
  type BoardNetworkApplyResult,
  type BoardNetworkInterface,
  type BoardNetworkStatus,
  type BoardWifiNetwork,
  type PageId,
  type SerialPortDescriptor,
  type SerialSessionSummary
} from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import { refreshDevices, toErrorMessage } from '../store'
import { adbStateLabel, formatRelative } from '../utils/format'

type NetworkTab = 'wifi' | 'wired'
type WifiField = 'adapter' | 'ssid' | 'password'
type NetworkTransport = 'adb' | 'serial'

interface GuideStep {
  number: string
  icon: string
  title: string
  text: string
}

export default defineComponent({
  name: 'NetworkPage',
  components: {
    AppIcon,
    PageHeader
  },
  emits: ['navigate'],
  data() {
    return {
      scanning: false,
      scanResult: null as AdbScanResult | null,
      scanError: '',
      targetSerial: '',
      statusLoading: false,
      statusError: '',
      networkStatus: null as BoardNetworkStatus | null,
      activeTab: 'wifi' as NetworkTab,

      wiredInterface: '',
      wiredAdapterError: '',
      wiredLoading: false,
      wiredResult: null as BoardNetworkApplyResult | null,

      wifiInterface: '',
      wifiAdapterError: '',
      wifiSsid: '',
      wifiPassword: '',
      showWifiPassword: false,
      wifiHidden: false,
      wifiSsidError: '',
      wifiPasswordError: '',
      wifiLoading: false,
      wifiResult: null as BoardNetworkApplyResult | null,

      wifiScanning: false,
      wifiNetworks: [] as BoardWifiNetwork[],
      wifiScanError: '',
      wifiScanWarnings: [] as string[],
      wifiScannedAt: '',

      activeTransport: 'adb' as NetworkTransport,
      serialPorts: [] as SerialPortDescriptor[],
      serialPortsLoading: false,
      serialPortsError: '',
      serialPort: '',
      serialBaudRate: SERIAL_DEFAULT_BAUD,
      serialBaudOptions: SERIAL_BAUD_OPTIONS,
      serialAutoBaud: true,
      serialUsername: 'root',
      serialPassword: 'robo',
      serialPasswordless: false,
      showSerialPassword: false,
      serialConnecting: false,
      serialError: '',
      serialPortError: '',
      serialUsernameError: '',
      serialPasswordError: '',
      serialSession: null as SerialSessionSummary | null,

      motionScopes: markRaw([] as ReturnType<typeof gsap.matchMedia>[]),
      guideSteps: [
        {
          number: '01',
          icon: 'usb',
          title: '选择控制通道',
          text: 'ADB 已可用时直接使用 USB ADB；没有 ADB 或 ADB 未授权时，改用调试串口登录板卡。'
        },
        {
          number: '02',
          icon: 'wifi',
          title: '识别网络能力',
          text: '连接成功后，工具会读取 NetworkManager 状态、网卡与当前 IP。'
        },
        {
          number: '03',
          icon: 'check',
          title: '选择方式并连接',
          text: '有线使用 DHCP；Wi-Fi 可选择附近网络或手动输入 SSID 和密码，然后一键下发。'
        }
      ] as GuideStep[]
    }
  },
  computed: {
    usbDevices(): AdbDevice[] {
      const devices = this.scanResult?.devices ?? []
      return devices.filter((device) => device.transport === 'USB')
    },
    readyUsbDevices(): AdbDevice[] {
      return this.usbDevices.filter((device) => device.state === 'device')
    },
    pendingUsbDevices(): AdbDevice[] {
      return this.usbDevices.filter((device) => device.state !== 'device')
    },
    networkAdbDevices(): AdbDevice[] {
      const devices = this.scanResult?.devices ?? []
      return devices.filter((device) => device.transport === '网络')
    },
    otherAdbDevices(): AdbDevice[] {
      const devices = this.scanResult?.devices ?? []
      return devices.filter(
        (device) => device.transport !== 'USB' && device.transport !== '网络'
      )
    },
    targetDevice(): AdbDevice | null {
      return this.readyUsbDevices.find((device) => device.serial === this.targetSerial) ?? null
    },
    isSerialMode(): boolean {
      return this.activeTransport === 'serial'
    },
    hasChannel(): boolean {
      return this.isSerialMode ? !!this.serialSession : !!this.targetDevice
    },
    channelReady(): boolean {
      return this.hasChannel
    },
    channelBusy(): boolean {
      return this.isSerialMode ? this.serialConnecting : this.scanning
    },
    channelWarning(): boolean {
      return this.isSerialMode ? !!this.serialError : !!this.scanFailure
    },
    channelStateLabel(): string {
      if (this.isSerialMode) {
        if (this.serialConnecting) return '正在登录'
        if (this.serialPortsLoading) return '正在扫描串口'
        return this.serialError ? '连接失败' : '串口未连接'
      }
      return this.scanning ? '正在扫描' : this.scanFailure ? 'ADB 未就绪' : '未选择'
    },
    channelTitle(): string {
      if (!this.isSerialMode) return this.targetTitle
      if (this.serialSession) return `串口控制台 · ${this.serialSession.path}`
      if (this.serialConnecting) return '正在登录串口控制台…'
      return '串口控制台'
    },
    channelMeta(): string {
      if (!this.isSerialMode) return this.targetMeta
      if (this.serialSession) {
        return `${this.serialSession.baudRate} bps · ${this.serialSession.username}${
          this.serialSession.passwordless ? ' · 免密' : ''
        }`
      }
      if (this.serialConnecting) return '正在按顺序尝试波特率并登录，请稍候…'
      return '选择调试串口、起始波特率与登录账号；默认从 115200 bps 开始。'
    },
    channelName(): string {
      return this.isSerialMode ? '串口控制台' : 'USB ADB'
    },
    channelLabel(): string {
      if (this.isSerialMode) return this.serialSession?.path ?? '串口'
      return this.targetDevice?.serial ?? ''
    },
    headerRefreshing(): boolean {
      if (this.isSerialMode) {
        return this.serialPortsLoading || this.serialConnecting || this.statusLoading
      }
      return this.scanning
    },
    refreshLabel(): string {
      if (!this.isSerialMode) return '刷新板卡'
      return this.serialSession ? '刷新串口状态' : '刷新串口'
    },
    serialErrorSummary(): string {
      const messages: string[] = []
      if (this.serialPortError) messages.push(this.serialPortError)
      if (this.serialUsernameError) messages.push(this.serialUsernameError)
      if (this.serialPasswordError) messages.push(this.serialPasswordError)
      return messages.length ? `无法连接串口：${messages.join(' ')}` : ''
    },
    serialConnectDisabled(): boolean {
      return this.operationBusy
    },
    scanFailure(): string {
      if (this.scanning) return ''
      if (this.scanError) return this.scanError
      const scan = this.scanResult
      if (!scan) return ''
      if (!scan.available) return scan.error || '未找到 adb，请先完成环境诊断。'
      if (scan.error) return scan.error
      return ''
    },
    operationBusy(): boolean {
      return (
        this.scanning ||
        this.statusLoading ||
        this.wiredLoading ||
        this.wifiLoading ||
        this.wifiScanning ||
        this.serialConnecting ||
        this.serialPortsLoading
      )
    },
    statusProblem(): string {
      return this.statusError || this.networkStatus?.error || ''
    },
    targetTitle(): string {
      if (this.targetDevice) return this.targetDevice.description
      if (this.scanning) return '正在查找 USB 板卡…'
      if (this.scanFailure) return 'ADB 尚未就绪'
      if (this.readyUsbDevices.length > 1) return '请选择要配置的板卡'
      if (this.scanResult) {
        return this.pendingUsbDevices.length ? 'USB 板卡尚未就绪' : '未检测到 USB 板卡'
      }
      return '等待连接 USB 板卡'
    },
    targetMeta(): string {
      if (this.targetDevice) {
        const product = this.targetDevice.product ? ` · ${this.targetDevice.product}` : ''
        return `${this.targetDevice.serial}${product}`
      }
      if (this.scanning) return '正在读取 adb devices -l 的输出，请稍候…'
      if (this.scanFailure) {
        return '请先完成环境诊断，安装或配置 adb 后再刷新；也可以切换到串口控制台。'
      }
      if (this.readyUsbDevices.length > 1) {
        return '检测到多块已授权的 USB 板卡，请选择本次目标。'
      }
      if (this.pendingUsbDevices.length) {
        return '检测到 USB 设备，但 ADB 尚未授权（unauthorized）；可改用串口控制台。'
      }
      return '通过 USB 连接板卡；ADB 已可用即可直接配网，不需要给板卡接屏幕。'
    },
    canOperate(): boolean {
      if (!this.hasChannel || !this.networkStatus) return false
      if (this.networkStatus.error || this.statusError) return false
      return (
        this.networkStatus.nmcliAvailable &&
        this.networkStatus.nmcliRunning === true &&
        this.networkStatus.ipAvailable
      )
    },
    wifiInterfaces(): BoardNetworkInterface[] {
      return (this.networkStatus?.interfaces ?? []).filter((item) => item.type === 'wifi')
    },
    wiredInterfaces(): BoardNetworkInterface[] {
      return (this.networkStatus?.interfaces ?? []).filter((item) => item.type === 'ethernet')
    },
    usbDebugInterfaces(): BoardNetworkInterface[] {
      return this.wiredInterfaces.filter((item) => this.isLikelyUsbDebugInterface(item))
    },
    usbDebugNames(): string {
      return this.usbDebugInterfaces.map((item) => item.name).join('、')
    },
    wiredSelectionHint(): string {
      if (this.wiredInterfaces.length > 1) {
        return '检测到多个有线网卡，请确认连接外接网线的接口。'
      }
      if (this.wiredInterfaces.length === 1 && !this.wiredInterface) {
        return '检测到可能用于 USB 调试的网络接口，请确认后再选择。'
      }
      if (this.wiredInterfaces.length === 1) {
        return '已自动选择唯一的有线网卡。'
      }
      return '请选择连接外接网线的网卡。'
    },
    selectedWifiAdapter(): BoardNetworkInterface | null {
      return this.wifiInterfaces.find((item) => item.name === this.wifiInterface) ?? null
    },
    selectedWiredAdapter(): BoardNetworkInterface | null {
      return this.wiredInterfaces.find((item) => item.name === this.wiredInterface) ?? null
    },
    selectedWifiNetwork(): BoardWifiNetwork | null {
      return this.wifiNetworks.find((network) => network.ssid === this.wifiSsid) ?? null
    },
    wifiCompatibilityError(): string {
      const network = this.selectedWifiNetwork
      if (!network || network.connectionSupported) return ''
      return network.unsupportedReason ? `${network.unsupportedReason}。` : '该 Wi-Fi 类型暂不支持。'
    },
    wifiErrorSummary(): string {
      const messages: string[] = []
      if (this.wifiAdapterError) messages.push(this.wifiAdapterError)
      if (this.wifiSsidError) messages.push(this.wifiSsidError)
      if (this.wifiPasswordError) messages.push(this.wifiPasswordError)
      if (this.wifiCompatibilityError) messages.push(this.wifiCompatibilityError)
      return messages.length ? `无法开始连接：${messages.join(' ')}` : ''
    },
    wifiPasswordHint(): string {
      const network = this.selectedWifiNetwork
      if (network && !network.requiresPassword) return '该网络为开放网络，无需填写密码。'
      return 'WPA/WPA2/WPA3 通常为 8–63 位；密码只发送到板卡，不写入本机日志。'
    },
    wifiSecurityText(): string {
      const network = this.selectedWifiNetwork
      if (network) {
        return network.security ? `安全类型：${network.security}` : '开放网络，无需密码'
      }
      return this.wifiSsid
        ? '未选择扫描结果，安全类型由板端自动判断'
        : '尚未选择网络'
    },
    privilegeLabel(): string {
      const privilege = this.networkStatus?.privilege
      if (privilege === 'root') return 'root'
      if (privilege === 'sudo') return '免密 sudo'
      if (privilege === 'none') return '受限用户'
      return '未知'
    },
    wifiFormLocked(): boolean {
      return (
        this.wifiLoading ||
        this.wiredLoading ||
        this.scanning ||
        this.statusLoading ||
        this.serialConnecting
      )
    },
    wiredFormLocked(): boolean {
      return (
        this.wiredLoading ||
        this.wifiLoading ||
        this.scanning ||
        this.statusLoading ||
        this.serialConnecting
      )
    },
    wifiScanDisabled(): boolean {
      return (
        !this.canOperate ||
        !this.wifiInterfaces.length ||
        this.wifiScanning ||
        this.wifiLoading ||
        this.wiredLoading ||
        this.scanning ||
        this.statusLoading
      )
    },
    wifiConnectDisabled(): boolean {
      return (
        !this.canOperate ||
        !this.wifiInterfaces.length ||
        this.wifiLoading ||
        this.wifiScanning ||
        this.wiredLoading ||
        this.scanning ||
        this.statusLoading
      )
    },
    wiredConnectDisabled(): boolean {
      return (
        !this.canOperate ||
        !this.wiredInterfaces.length ||
        this.wiredLoading ||
        this.wifiScanning ||
        this.wifiLoading ||
        this.scanning ||
        this.statusLoading
      )
    }
  },
  mounted() {
    void this.refreshTargets()
  },
  beforeUnmount() {
    for (const scope of [...this.motionScopes]) scope.revert()
    this.motionScopes.splice(0)
    this.wifiPassword = ''
    this.serialPassword = ''
    const session = this.serialSession
    if (session) {
      void window.toolchain.closeSerialConsole(session.sessionId).catch(() => undefined)
    }
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    formatRelative(value: string): string {
      return formatRelative(value)
    },
    formatDeviceState(state: string): string {
      return adbStateLabel(state)
    },
    interfaceTypeLabel(type: string): string {
      if (type === 'wifi') return '无线'
      if (type === 'ethernet') return '有线'
      return '其它'
    },
    interfaceTypeIcon(type: string): string {
      return type === 'wifi' ? 'wifi' : 'link'
    },
    isLikelyUsbDebugInterface(adapter: BoardNetworkInterface): boolean {
      return (
        adapter.name === 'enP4p65s0' ||
        Boolean(adapter.ipv4 && adapter.ipv4.startsWith('192.168.137.'))
      )
    },
    wiredOptionLabel(adapter: BoardNetworkInterface): string {
      const address = adapter.ipv4 ? ` · ${adapter.ipv4}` : ''
      const caution = this.isLikelyUsbDebugInterface(adapter) ? ' · 可能是 USB 调试网络' : ''
      return `${adapter.name} · ${this.interfaceStateLabel(adapter.state)}${address}${caution}`
    },
    interfaceStateLabel(state: string): string {
      const normalized = state.trim().toLowerCase()
      if (normalized === 'connected') return '已连接'
      if (normalized === 'disconnected') return '未连接'
      if (normalized === 'unavailable') return '不可用'
      if (normalized === 'unmanaged') return '未托管'
      if (normalized === 'connecting') return '连接中'
      if (normalized === 'deactivating') return '断开中'
      if (normalized.includes('externally')) return '外部连接'
      return state || '未知'
    },
    signalLevel(signal: number): number {
      if (signal >= 75) return 4
      if (signal >= 50) return 3
      if (signal >= 25) return 2
      if (signal > 0) return 1
      return 0
    },
    async refreshActive(): Promise<void> {
      if (this.isSerialMode) {
        if (this.serialSession) await this.loadSerialStatus()
        else await this.loadSerialPorts()
        return
      }
      await this.refreshTargets()
    },
    async onTransportChange(): Promise<void> {
      this.serialError = ''
      this.serialPortError = ''
      this.serialUsernameError = ''
      this.serialPasswordError = ''
      this.activeTab = 'wifi'
      if (this.isSerialMode) {
        this.resetBoardState()
        await this.loadSerialPorts()
        return
      }
      if (this.serialSession) await this.disconnectSerial()
      this.resetBoardState()
      await this.refreshTargets()
    },
    serialPortLabel(port: SerialPortDescriptor): string {
      const name = port.friendlyName?.trim()
      const parts = [port.path]
      if (name) parts.push(name)
      else if (port.manufacturer?.trim()) parts.push(port.manufacturer.trim())
      return parts.join(' · ')
    },
    async loadSerialPorts(): Promise<void> {
      if (this.serialPortsLoading) return
      this.serialPortsLoading = true
      this.serialPortsError = ''
      try {
        const ports = await window.toolchain.listSerialPorts()
        this.serialPorts = ports
        if (!ports.length) {
          this.serialPortsError =
            '未发现调试串口。请确认 USB 转串口线已插入，并在设备管理器中识别到 COM 端口。'
        }
        if (!ports.some((port) => port.path === this.serialPort)) {
          const usb = ports.filter((port) => !/蓝牙|bluetooth/i.test(port.friendlyName ?? ''))
          if (usb.length === 1) this.serialPort = usb[0].path
          else if (ports.length === 1) this.serialPort = ports[0].path
          else this.serialPort = ''
        }
      } catch (error) {
        this.serialPortsError = toErrorMessage(error)
      } finally {
        this.serialPortsLoading = false
      }
    },
    validateSerialForm(): boolean {
      this.serialPortError = ''
      this.serialUsernameError = ''
      this.serialPasswordError = ''
      if (!this.serialPort) this.serialPortError = '请选择调试串口。'
      const username = this.serialUsername.trim()
      if (!username) this.serialUsernameError = '请输入串口登录用户名。'
      else if (/[\u0000-\u001f\u007f-\u009f\s]/.test(username)) {
        this.serialUsernameError = '用户名不能包含空白或控制字符。'
      }
      if (!this.serialPasswordless) {
        if (!this.serialPassword) {
          this.serialPasswordError = '请输入串口登录密码，或勾选免密登录。'
        } else if (/[\u0000-\u001f\u007f-\u009f]/.test(this.serialPassword)) {
          this.serialPasswordError = '密码不能包含控制字符。'
        } else if (this.serialPassword.length > 128) {
          this.serialPasswordError = '密码最多 128 个字符。'
        }
      }
      return !this.serialErrorSummary
    },
    focusSerialSummary(): void {
      this.$nextTick(() => {
        const summary = this.$refs.serialErrorSummary as HTMLElement | undefined
        summary?.focus()
      })
    },
    async connectSerial(): Promise<void> {
      if (this.serialConnectDisabled) return
      this.serialError = ''
      if (!this.validateSerialForm()) {
        this.focusSerialSummary()
        return
      }
      this.serialConnecting = true
      try {
        const result = await window.toolchain.connectSerialConsole({
          path: this.serialPort,
          baudRate: this.serialBaudRate,
          autoBaud: this.serialAutoBaud,
          username: this.serialUsername.trim(),
          password: this.serialPasswordless ? '' : this.serialPassword,
          passwordless: this.serialPasswordless
        })
        if (!result.ok || !result.session) {
          this.serialSession = null
          this.serialError = result.message
          return
        }
        this.serialSession = result.session
        this.serialPassword = ''
        this.showSerialPassword = false
        this.statusError = ''
        this.networkStatus = result.status
        if (result.status) {
          this.syncSelections(result.status)
          this.maybeSwitchTab(result.status)
          this.motionReveal('.network-interface-row')
        }
        this.$message.success(result.message)
      } catch (error) {
        this.serialSession = null
        this.serialError = toErrorMessage(error)
      } finally {
        this.serialConnecting = false
      }
    },
    async disconnectSerial(): Promise<void> {
      const session = this.serialSession
      this.serialSession = null
      this.serialError = ''
      this.resetBoardState()
      if (!session) return
      try {
        await window.toolchain.closeSerialConsole(session.sessionId)
      } catch (error) {
        this.serialError = toErrorMessage(error)
      }
    },
    async loadSerialStatus(): Promise<void> {
      if (!this.serialSession) return
      this.statusLoading = true
      this.statusError = ''
      this.networkStatus = null
      try {
        const status = await window.toolchain.getSerialNetworkStatus(this.serialSession.sessionId)
        this.networkStatus = status
        this.syncSelections(status)
        this.maybeSwitchTab(status)
        this.motionReveal('.network-interface-row')
      } catch (error) {
        this.statusError = toErrorMessage(error)
        this.networkStatus = null
      } finally {
        this.statusLoading = false
      }
    },
    async refreshTargets(): Promise<void> {
      if (this.operationBusy) return
      this.scanning = true
      this.scanError = ''
      try {
        const result = await refreshDevices()
        this.scanResult = result
        if (!result.available) {
          this.scanError = result.error || '未找到 adb，请先完成环境诊断。'
        } else if (result.error) {
          this.scanError = result.error
        }
        const ready = result.devices.filter(
          (device) => device.transport === 'USB' && device.state === 'device'
        )
        const previous = this.targetSerial
        let next = ready.find((device) => device.serial === previous)?.serial ?? ''
        if (!next && ready.length === 1) next = ready[0].serial
        this.targetSerial = next
        if (next !== previous) this.resetBoardState()
        if (next) {
          await this.loadStatus()
        } else {
          this.resetBoardState()
        }
      } catch (error) {
        this.scanError = toErrorMessage(error)
        this.scanResult = null
        this.targetSerial = ''
        this.resetBoardState()
      } finally {
        this.scanning = false
      }
    },
    async handleTargetChange(): Promise<void> {
      this.resetBoardState()
      if (this.targetSerial) await this.loadStatus()
    },
    async loadStatus(): Promise<void> {
      if (!this.targetSerial) {
        this.networkStatus = null
        return
      }
      this.statusLoading = true
      this.statusError = ''
      this.networkStatus = null
      try {
        const status = await window.toolchain.getBoardNetworkStatus(this.targetSerial)
        this.networkStatus = status
        this.syncSelections(status)
        this.maybeSwitchTab(status)
        this.motionReveal('.network-interface-row')
      } catch (error) {
        this.statusError = toErrorMessage(error)
        this.networkStatus = null
      } finally {
        this.statusLoading = false
      }
    },
    syncSelections(status: BoardNetworkStatus): void {
      const previousWired = this.wiredInterface
      const previousWifi = this.wifiInterface
      const ethernet = status.interfaces.filter((item) => item.type === 'ethernet')
      const wifi = status.interfaces.filter((item) => item.type === 'wifi')

      if (!ethernet.some((item) => item.name === this.wiredInterface)) {
        this.wiredInterface =
          ethernet.length === 1 && !this.isLikelyUsbDebugInterface(ethernet[0])
            ? ethernet[0].name
            : ''
      }
      if (!wifi.some((item) => item.name === this.wifiInterface)) {
        this.wifiInterface = wifi.length === 1 ? wifi[0].name : ''
      }
      if (this.wiredInterface) this.wiredAdapterError = ''
      if (this.wifiInterface) this.wifiAdapterError = ''
      if (this.wiredInterface !== previousWired) {
        this.wiredResult = null
      }
      if (this.wifiInterface !== previousWifi) {
        this.wifiResult = null
        this.clearWifiScanState()
      }
    },
    maybeSwitchTab(status: BoardNetworkStatus): void {
      if (status.error) return
      const hasWifi = status.interfaces.some((item) => item.type === 'wifi')
      const hasWired = status.interfaces.some((item) => item.type === 'ethernet')
      if (this.activeTab === 'wifi' && !hasWifi && hasWired) {
        this.activeTab = 'wired'
      } else if (this.activeTab === 'wired' && !hasWired && hasWifi) {
        this.activeTab = 'wifi'
      }
    },
    resetBoardState(): void {
      this.statusError = ''
      this.networkStatus = null
      this.wiredInterface = ''
      this.wiredAdapterError = ''
      this.wiredResult = null
      this.wifiInterface = ''
      this.wifiAdapterError = ''
      this.wifiSsid = ''
      this.wifiPassword = ''
      this.showWifiPassword = false
      this.wifiHidden = false
      this.wifiSsidError = ''
      this.wifiPasswordError = ''
      this.wifiResult = null
      this.clearWifiScanState()
    },
    clearWifiScanState(): void {
      this.wifiNetworks = []
      this.wifiScanError = ''
      this.wifiScanWarnings = []
      this.wifiScannedAt = ''
    },
    motionReveal(selector: string): void {
      if (typeof window === 'undefined') return
      if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return
      this.$nextTick(() => {
        const root = this.$refs.networkRoot as HTMLElement | undefined
        if (!root) return
        const targets = Array.from(root.querySelectorAll<HTMLElement>(selector))
        if (!targets.length) return
        const media = gsap.matchMedia()
        this.motionScopes.push(media)
        media.add(
          '(prefers-reduced-motion: no-preference)',
          () => {
            const tween = gsap.from(targets, {
              autoAlpha: 0,
              y: 8,
              duration: 0.3,
              stagger: Math.min(0.03, 0.25 / Math.max(1, targets.length - 1)),
              ease: 'power1.out',
              clearProps: 'opacity,visibility,transform',
              onComplete: () => {
                window.setTimeout(() => {
                  const index = this.motionScopes.indexOf(media)
                  if (index >= 0) this.motionScopes.splice(index, 1)
                  media.revert()
                }, 0)
              }
            })
            return () => tween.kill()
          },
          root
        )
      })
    },
    async scanWifi(): Promise<void> {
      if (this.wifiScanDisabled) return
      this.wifiScanning = true
      this.wifiScanError = ''
      try {
        const result = this.isSerialMode
          ? await window.toolchain.scanSerialWifi(
              this.serialSession?.sessionId ?? '',
              this.wifiInterface || undefined
            )
          : await window.toolchain.scanBoardWifi(
              this.targetSerial,
              this.wifiInterface || undefined
            )
        if (result.error) {
          this.wifiScanError = result.error
        } else {
          this.wifiNetworks = result.networks
          this.wifiScannedAt = result.checkedAt
          this.wifiScanError = ''
        }
        const statusWarnings = this.networkStatus?.warnings ?? []
        this.wifiScanWarnings = result.warnings.filter(
          (warning) => !statusWarnings.includes(warning)
        )
        if (this.networkStatus && result.wifiEnabled !== null) {
          this.networkStatus.wifiEnabled = result.wifiEnabled
        }
        if (!result.error) this.motionReveal('.wifi-network-item')
      } catch (error) {
        this.wifiScanError = toErrorMessage(error)
      } finally {
        this.wifiScanning = false
      }
    },
    selectWifiNetwork(network: BoardWifiNetwork): void {
      if (!network.connectionSupported) return
      const changed = this.wifiSsid !== network.ssid
      this.wifiSsid = network.ssid
      this.wifiHidden = false
      this.wifiSsidError = ''
      this.wifiPasswordError = ''
      this.wifiAdapterError = ''
      this.wifiResult = null
      if (changed || !network.requiresPassword) {
        this.wifiPassword = ''
        this.showWifiPassword = false
      }
    },
    onWifiSsidInput(): void {
      this.wifiSsidError = ''
      this.wifiPasswordError = ''
      this.wifiResult = null
    },
    onWifiPasswordInput(): void {
      this.wifiPasswordError = ''
      this.wifiResult = null
    },
    onWifiInterfaceChange(): void {
      this.wifiAdapterError = ''
      this.wifiResult = null
      this.clearWifiScanState()
    },
    onWifiHiddenChange(): void {
      this.wifiResult = null
    },
    onWiredInterfaceChange(): void {
      this.wiredAdapterError = ''
      this.wiredResult = null
    },
    validateWifiForm(): boolean {
      this.wifiAdapterError = ''
      this.wifiSsidError = ''
      this.wifiPasswordError = ''

      if (!this.wifiInterfaces.length) {
        this.wifiAdapterError = '未检测到无线网卡。'
      } else if (!this.wifiInterface) {
        this.wifiAdapterError = '请选择无线网卡。'
      }

      const ssid = this.wifiSsid
      if (!ssid.trim()) {
        this.wifiSsidError = '请输入 Wi-Fi 名称（SSID）。'
      } else if (/[\u0000-\u001f\u007f-\u009f]/.test(ssid)) {
        this.wifiSsidError = 'SSID 不能包含控制字符。'
      } else if (new TextEncoder().encode(ssid).length > 32) {
        this.wifiSsidError = 'SSID 最长 32 字节。'
      }

      const network = this.selectedWifiNetwork
      if (network) {
        if (!network.requiresPassword && this.wifiPassword) {
          this.wifiPasswordError = '该网络为开放网络，无需填写密码。'
        } else if (network.requiresPassword && !this.wifiPassword) {
          this.wifiPasswordError = '请输入该 Wi-Fi 的密码。'
        }
      }
      if (!this.wifiPasswordError && this.wifiPassword) {
        if (/[\u0000-\u001f\u007f-\u009f]/.test(this.wifiPassword)) {
          this.wifiPasswordError = '密码不能包含控制字符。'
        } else if (this.wifiPassword.length > 64) {
          this.wifiPasswordError = '密码最多 64 个字符。'
        }
      }

      return !this.wifiErrorSummary
    },
    focusWifiSummary(): void {
      this.$nextTick(() => {
        const summary = this.$refs.wifiErrorSummary as HTMLElement | undefined
        summary?.focus()
      })
    },
    focusWifiField(field: WifiField): void {
      const ref =
        field === 'adapter'
          ? this.$refs.wifiAdapterSelect
          : field === 'ssid'
            ? this.$refs.wifiSsidInput
            : this.$refs.wifiPasswordInput
      const target = ref as { focus?: () => void } | undefined
      target?.focus?.()
    },
    async connectWifi(): Promise<void> {
      if (this.wifiConnectDisabled) return
      this.wifiResult = null
      if (!this.validateWifiForm()) {
        this.focusWifiSummary()
        return
      }
      this.wifiLoading = true
      try {
        const result = this.isSerialMode
          ? await window.toolchain.connectSerialWifi({
              sessionId: this.serialSession?.sessionId ?? '',
              interfaceName: this.wifiInterface || undefined,
              ssid: this.wifiSsid,
              password: this.wifiPassword,
              hidden: this.wifiHidden
            })
          : await window.toolchain.connectBoardWifi({
              serial: this.targetSerial,
              interfaceName: this.wifiInterface || undefined,
              ssid: this.wifiSsid,
              password: this.wifiPassword,
              hidden: this.wifiHidden
            })
        this.applyBoardResult(result)
        this.wifiResult = result
        if (result.ok) {
          this.wifiPassword = ''
          this.showWifiPassword = false
          this.wifiPasswordError = ''
          this.wifiSsidError = ''
          this.wifiAdapterError = ''
          this.$message.success(result.message)
        }
      } catch (error) {
        this.wifiResult = this.localFailureResult(toErrorMessage(error), 'wifi')
      } finally {
        this.wifiLoading = false
      }
    },
    async connectWired(): Promise<void> {
      if (this.wiredConnectDisabled) return
      this.wiredResult = null
      this.wiredAdapterError = ''
      if (!this.wiredInterfaces.length) {
        this.wiredAdapterError = '未检测到有线网卡。'
        return
      }
      if (!this.wiredInterface) {
        this.wiredAdapterError = '请选择有线网卡。'
        this.$nextTick(() => {
          const select = this.$refs.wiredAdapterSelect as { focus?: () => void } | undefined
          select?.focus?.()
        })
        return
      }
      this.wiredLoading = true
      try {
        const result = this.isSerialMode
          ? await window.toolchain.connectSerialWired({
              sessionId: this.serialSession?.sessionId ?? '',
              interfaceName: this.wiredInterface || undefined
            })
          : await window.toolchain.connectBoardWired({
              serial: this.targetSerial,
              interfaceName: this.wiredInterface || undefined
            })
        this.applyBoardResult(result)
        this.wiredResult = result
        if (result.ok) this.$message.success(result.message)
      } catch (error) {
        this.wiredResult = this.localFailureResult(toErrorMessage(error), 'wired')
      } finally {
        this.wiredLoading = false
      }
    },
    applyBoardResult(result: BoardNetworkApplyResult): void {
      if (!result.status) return
      this.networkStatus = result.status
      this.statusError = ''
      this.syncSelections(result.status)
      this.maybeSwitchTab(result.status)
    },
    localFailureResult(
      message: string,
      kind: NetworkTab
    ): BoardNetworkApplyResult {
      return {
        ok: false,
        message,
        checkedAt: new Date().toISOString(),
        serial: this.channelLabel || this.targetSerial,
        interfaceName: kind === 'wifi' ? this.wifiInterface || null : this.wiredInterface || null,
        ipv4: null,
        gateway: null,
        status: this.networkStatus
      }
    },
    async copyIp(ip: string): Promise<void> {
      try {
        await window.toolchain.copyText(ip)
        this.$message.success('IP 已复制')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    }
  }
})
</script>

<style scoped>
.network-page {
  padding-bottom: 36px;
}

.network-scan-error {
  align-items: center;
  margin-bottom: 14px;
}

.network-scan-error__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.network-scan-error__body strong {
  color: var(--rp-danger);
  font-size: 12px;
}

.network-scan-error__body span {
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.network-channel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px 20px;
  padding: 14px 20px;
  margin-bottom: 16px;
}

.network-channel__copy {
  flex: 1 1 360px;
  min-width: 0;
}

.network-channel__copy h2 {
  margin: 2px 0 0;
  color: var(--rp-ink);
  font-size: 17px;
  font-weight: 700;
}

.network-channel__copy p:not(.rp-section-label) {
  max-width: 720px;
  margin: 5px 0 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.6;
}

.network-channel__switch {
  flex: none;
}

.network-target {
  padding: 18px 20px;
  margin-bottom: 16px;
  overflow: hidden;
  background:
    radial-gradient(circle at 96% -15%, rgba(10, 60, 150, 0.08), transparent 34%),
    var(--rp-card);
}

.network-target__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px 20px;
}

.network-target__main {
  display: flex;
  flex: 1 1 420px;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.network-target__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border: 1px solid var(--rp-brand-100);
  border-radius: 13px;
}

.network-target__copy {
  min-width: 0;
}

.network-target__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}

.network-target__title-row h2 {
  margin: 0;
  color: var(--rp-ink);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.network-target__meta {
  margin: 5px 0 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.network-target__controls {
  display: flex;
  flex: none;
  align-items: center;
  max-width: 100%;
}

.network-target__select {
  width: 320px;
  max-width: 100%;
}

.network-target__single {
  color: var(--rp-muted);
  font-size: 11px;
  white-space: nowrap;
}

.network-target__content {
  margin-top: 15px;
}

.serial-form {
  margin-top: 14px;
}

.network-serial-error {
  margin-top: 10px;
}

.serial-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
  margin-top: 12px;
}

.serial-port-control {
  display: flex;
  align-items: center;
  gap: 8px;
}

.serial-port-control .network-select {
  flex: 1;
  min-width: 0;
}

.serial-form .network-actions {
  max-width: 320px;
}

.serial-session {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  align-items: center;
  gap: 10px 16px;
  margin-top: 14px;
  padding: 11px 12px;
  background: var(--rp-brand-50);
  border: 1px solid var(--rp-line-soft);
  border-radius: 11px;
}

.serial-session div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.serial-session span {
  color: var(--rp-muted);
  font-size: 10px;
}

.serial-session strong {
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.network-facts {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 0.7fr);
  gap: 10px;
  padding: 10px 12px;
  background: var(--rp-brand-50);
  border: 1px solid var(--rp-line-soft);
  border-radius: 11px;
}

.network-fact {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.network-fact span {
  color: var(--rp-muted);
  font-size: 10px;
  line-height: 1.4;
}

.network-fact strong {
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.45;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.network-advisories {
  display: grid;
  gap: 5px;
  margin-top: 10px;
  padding: 8px 10px;
  color: var(--rp-warning);
  font-size: 10.5px;
  line-height: 1.55;
  background: var(--rp-warning-soft);
  border: 1px solid #f0e0bd;
  border-radius: 10px;
}

.network-advisory {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
}

.network-advisory span {
  overflow-wrap: anywhere;
}

.network-target__pending,
.network-target__note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 10px;
  padding: 7px 9px;
  color: var(--rp-warning);
  font-size: 10.5px;
  line-height: 1.55;
  border-radius: 9px;
  overflow-wrap: anywhere;
}

.network-target__pending {
  background: var(--rp-warning-soft);
  border: 1px solid #f0e0bd;
}

.network-target__note {
  color: var(--rp-brand-700);
  background: var(--rp-brand-50);
  border: 1px solid var(--rp-brand-100);
}

.network-interfaces {
  display: grid;
  gap: 6px;
  margin-top: 11px;
}

.network-interface-row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) auto;
  align-items: center;
  gap: 9px;
  min-height: 46px;
  padding: 7px 10px;
  background: #fff;
  border: 1px solid var(--rp-line-soft);
  border-radius: 10px;
}

.network-interface-row.is-connected {
  background: var(--rp-brand-50);
  border-color: var(--rp-brand-100);
}

.network-interface-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 8px;
}

.network-interface-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.network-interface-copy strong {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 650;
  overflow-wrap: anywhere;
}

.network-interface-copy strong span {
  color: var(--rp-muted);
  font-size: 10px;
  font-weight: 500;
}

.network-interface-copy .network-interface-tag {
  padding: 1px 5px;
  color: var(--rp-warning);
  font-size: 9px;
  font-weight: 600;
  background: var(--rp-warning-soft);
  border: 1px solid #f0e0bd;
  border-radius: 99px;
}

.network-interface-copy small {
  color: var(--rp-muted);
  font-size: 10px;
  line-height: 1.45;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.network-interface-address {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  color: var(--rp-brand-700);
  font-family: 'Cascadia Code', 'SFMono-Regular', Consolas, monospace;
  font-size: 10.5px;
  line-height: 1.45;
  white-space: nowrap;
}

.network-interface-address small {
  color: var(--rp-muted);
  font-family: inherit;
  font-size: 9.5px;
}

.network-target__empty-interfaces {
  margin: 11px 2px 0;
  color: var(--rp-muted);
  font-size: 11px;
}

.network-loading-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 20px;
  margin-bottom: 16px;
}

.network-loading-card strong {
  display: block;
  color: var(--rp-ink);
  font-size: 12.5px;
}

.network-loading-card p {
  margin: 4px 0 0;
  color: var(--rp-muted);
  font-size: 11px;
}

.network-spinner {
  display: inline-block;
  flex: none;
  width: 22px;
  height: 22px;
  border: 2px solid var(--rp-brand-100);
  border-top-color: var(--rp-brand-600);
  border-radius: 50%;
  animation: network-spin 0.85s linear infinite;
}

.network-spinner--small {
  width: 14px;
  height: 14px;
  border-width: 1.5px;
}

@keyframes network-spin {
  to {
    transform: rotate(360deg);
  }
}

.network-blocked {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 20px;
  margin-bottom: 16px;
  border-color: #f2d3ce;
  background: linear-gradient(135deg, #fffafa, #fff 58%);
}

.network-blocked__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  color: var(--rp-danger);
  background: var(--rp-danger-soft);
  border-radius: 13px;
}

.network-blocked__body {
  min-width: 0;
}

.network-blocked__body h2 {
  margin: 3px 0 7px;
  color: var(--rp-ink);
  font-size: 17px;
  font-weight: 700;
}

.network-blocked__body p {
  margin: 0;
  color: var(--rp-muted);
  font-size: 12px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.network-blocked__message {
  color: var(--rp-danger);
}

.network-blocked__body .network-blocked__hint {
  margin-top: 8px;
  color: var(--rp-muted);
  font-size: 11px;
}

.network-blocked .el-button {
  margin-top: 14px;
}

.network-config {
  padding: 18px 20px 16px;
  animation: rp-fade-in 0.24s ease both;
}

.network-config__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 4px;
}

.network-config__head h2,
.network-guide__head h2 {
  margin: 2px 0 0;
  color: var(--rp-ink);
  font-size: 18px;
  font-weight: 700;
}

.network-config__head p:not(.rp-section-label),
.network-guide__head p:not(.rp-section-label) {
  max-width: 700px;
  margin: 6px 0 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.65;
}

.network-target-pill {
  flex: none;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: 'Cascadia Code', 'SFMono-Regular', Consolas, monospace;
  font-size: 10px;
}

.network-tabs {
  margin-top: 6px;
}

.network-tabs :deep(.el-tabs__header) {
  margin-bottom: 16px;
}

.network-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
  background-color: var(--rp-line-soft);
}

.network-tab-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.network-pane {
  min-height: 300px;
}

.network-availability {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 300px;
  padding: 36px 20px;
  text-align: center;
}

.network-availability__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 14px;
}

.network-availability h3 {
  margin: 13px 0 0;
  color: var(--rp-ink);
  font-size: 14px;
  font-weight: 650;
}

.network-availability p {
  max-width: 380px;
  margin: 7px 0 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.65;
}

.wifi-layout {
  display: grid;
  grid-template-columns: minmax(280px, 0.92fr) minmax(0, 1.08fr);
  gap: 18px;
  align-items: start;
}

.wifi-scan-pane {
  min-width: 0;
  padding: 14px;
  background: var(--rp-brand-50);
  border: 1px solid var(--rp-line-soft);
  border-radius: 14px;
}

.network-subhead {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.network-subhead--compact {
  justify-content: flex-start;
  margin-bottom: 2px;
}

.network-subhead h3 {
  margin: 2px 0 0;
  color: var(--rp-ink);
  font-size: 14px;
  font-weight: 650;
  line-height: 1.35;
}

.network-subhead__meta {
  margin: 4px 0 0;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.55;
}

.network-small-button {
  flex: none;
}

.network-scan-pane__notice {
  margin-top: 11px;
}

.network-scan-pane__notes {
  display: grid;
  gap: 5px;
  margin-top: 10px;
  padding: 7px 9px;
  color: var(--rp-warning);
  font-size: 10px;
  line-height: 1.5;
  background: var(--rp-warning-soft);
  border: 1px solid #f0e0bd;
  border-radius: 9px;
}

.network-wired-warning {
  padding: 8px 10px;
  font-size: 10.2px;
  background: var(--rp-warning-soft);
  border: 1px solid #f0e0bd;
  border-radius: 10px;
}

.wifi-scan-progress {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 11px;
  color: var(--rp-muted);
  font-size: 10.5px;
}

.wifi-list {
  display: grid;
  gap: 5px;
  max-height: 320px;
  margin-top: 11px;
  padding-right: 3px;
  overflow-y: auto;
}

.wifi-list::-webkit-scrollbar {
  width: 5px;
}

.wifi-list::-webkit-scrollbar-thumb {
  background: var(--rp-brand-200);
  border-radius: 99px;
}

.wifi-network-item {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 9px 10px;
  color: inherit;
  text-align: left;
  background: #fff;
  border: 1px solid var(--rp-line-soft);
  border-radius: 10px;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease;
}

.wifi-network-item:hover:not(:disabled) {
  border-color: var(--rp-brand-300);
  background: #fbfdff;
}

.wifi-network-item:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--rp-brand-500);
}

.wifi-network-item.is-selected {
  background: var(--rp-brand-soft);
  border-color: var(--rp-brand-400);
  box-shadow: inset 3px 0 0 var(--rp-brand-700);
}

.wifi-network-item.is-current {
  border-color: var(--rp-brand-200);
}

.wifi-network-item.is-unsupported:disabled {
  cursor: not-allowed;
  opacity: 0.62;
}

.wifi-signal {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 14px;
}

.wifi-signal i {
  display: block;
  width: 3px;
  background: var(--rp-line);
  border-radius: 2px;
}

.wifi-signal i:nth-child(1) {
  height: 4px;
}

.wifi-signal i:nth-child(2) {
  height: 7px;
}

.wifi-signal i:nth-child(3) {
  height: 10px;
}

.wifi-signal i:nth-child(4) {
  height: 14px;
}

.wifi-signal i.is-on {
  background: var(--rp-brand-600);
}

.wifi-network-item__copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.wifi-network-item__copy strong {
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.wifi-network-item__copy small {
  color: var(--rp-muted);
  font-size: 9.8px;
  line-height: 1.45;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wifi-network-item__copy em {
  color: var(--rp-warning);
  font-size: 9.8px;
  font-style: normal;
  line-height: 1.45;
}

.wifi-network-item__side {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  color: var(--rp-brand-700);
}

.wifi-network-item__current {
  padding: 1px 5px;
  color: var(--rp-brand-700);
  font-size: 9px;
  font-weight: 650;
  background: #fff;
  border: 1px solid var(--rp-brand-200);
  border-radius: 99px;
}

.wifi-scan-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  padding: 24px 12px;
  text-align: center;
}

.wifi-scan-empty p {
  margin: 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  font-weight: 600;
}

.wifi-scan-empty span {
  max-width: 280px;
  margin-top: 5px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.55;
}

.wifi-form {
  min-width: 0;
}

.network-form-error {
  margin: 10px 0 13px;
  padding: 9px 11px;
  color: var(--rp-danger);
  font-size: 10.8px;
  line-height: 1.55;
  background: var(--rp-danger-soft);
  border: 1px solid #f3cdca;
  border-radius: 10px;
  outline: none;
}

.network-form-error:focus {
  box-shadow: 0 0 0 3px rgba(185, 28, 28, 0.12);
}

.network-form-error__title {
  font-weight: 600;
}

.network-form-error__links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 5px;
}

.network-form-error__links > span {
  color: var(--rp-muted);
  font-size: 10px;
}

.network-error-link {
  padding: 0;
  color: var(--rp-danger);
  font: inherit;
  text-decoration: underline;
  background: none;
  border: 0;
  border-radius: 2px;
  cursor: pointer;
}

.network-error-link:focus-visible {
  outline: 2px solid var(--rp-brand-500);
  outline-offset: 2px;
}

.network-field {
  margin-bottom: 13px;
}

.field-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 650;
}

.field-label__meta {
  color: var(--rp-muted);
  font-size: 10px;
  font-weight: 500;
}

.network-input,
.network-select {
  width: 100%;
}

.field-hint {
  display: block;
  margin-top: 5px;
  color: var(--rp-muted);
  font-size: 10px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.field-error {
  display: block;
  margin-top: 4px;
  color: var(--rp-danger);
  font-size: 10px;
  line-height: 1.45;
}

.password-control {
  display: flex;
  align-items: center;
  gap: 7px;
}

.password-control .network-input {
  flex: 1;
  min-width: 0;
}

.password-toggle {
  flex: none;
  height: 34px;
  padding: 0 12px;
  color: var(--rp-brand-700);
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  background: #fff;
  border: 1px solid var(--rp-line);
  border-radius: 9px;
  cursor: pointer;
}

.password-toggle:hover {
  border-color: var(--rp-brand-300);
  background: var(--rp-brand-50);
}

.password-toggle:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--rp-brand-500);
}

.network-checkbox {
  height: auto;
  margin-top: 1px;
  color: var(--rp-ink);
}

.network-checkbox :deep(.el-checkbox__label) {
  color: var(--rp-ink);
  font-size: 11px;
}

.network-actions {
  display: flex;
  gap: 9px;
  margin-top: 14px;
}

.network-primary-button {
  width: 100%;
  height: 40px;
  font-size: 12px;
  font-weight: 650;
}

.network-primary-button :deep(span) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.network-privacy {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 9px 0 0;
  color: var(--rp-muted);
  font-size: 9.8px;
  line-height: 1.55;
}

.network-privacy :deep(.app-icon) {
  flex: none;
  margin-top: 1px;
  color: var(--rp-brand-600);
}

.network-result {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-top: 12px;
  padding: 10px 11px;
  font-size: 10.8px;
  line-height: 1.55;
  border: 1px solid;
  border-radius: 10px;
}

.network-result.is-success {
  color: var(--rp-brand-700);
  background: var(--rp-brand-50);
  border-color: var(--rp-brand-200);
}

.network-result.is-error {
  color: var(--rp-danger);
  background: var(--rp-danger-soft);
  border-color: #f3cdca;
}

.network-result__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  background: #fff;
  border-radius: 7px;
}

.network-result__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.network-result__body strong {
  font-size: 11.5px;
  font-weight: 650;
}

.network-result__body > span {
  overflow-wrap: anywhere;
}

.network-result__address {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  color: var(--rp-ink);
  font-family: 'Cascadia Code', 'SFMono-Regular', Consolas, monospace;
  font-size: 10px;
}

.network-result__copy {
  padding: 0;
  color: var(--rp-brand-700);
  font-family: inherit;
  font-size: 10px;
  text-decoration: underline;
  background: none;
  border: 0;
  cursor: pointer;
}

.network-result__copy:focus-visible {
  outline: 2px solid var(--rp-brand-500);
  outline-offset: 2px;
}

.wired-layout {
  display: grid;
  grid-template-columns: minmax(260px, 0.9fr) minmax(0, 1.1fr);
  gap: 18px;
  align-items: start;
}

.wired-interface-pane {
  min-width: 0;
  padding: 14px;
  background: var(--rp-brand-50);
  border: 1px solid var(--rp-line-soft);
  border-radius: 14px;
}

.wired-adapter-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px solid var(--rp-line-soft);
}

.wired-adapter-summary div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.wired-adapter-summary span {
  color: var(--rp-muted);
  font-size: 9.5px;
}

.wired-adapter-summary strong {
  color: var(--rp-ink);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.wired-action-pane {
  min-width: 0;
}

.network-callout {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 13px;
  background: #fff;
  border: 1px solid var(--rp-line-soft);
  border-radius: 14px;
}

.network-callout__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 11px;
}

.network-callout h3 {
  margin: 1px 0 0;
  color: var(--rp-ink);
  font-size: 13px;
  font-weight: 650;
}

.network-callout p {
  margin: 6px 0 0;
  color: var(--rp-muted);
  font-size: 10.8px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.network-callout code {
  padding: 1px 4px;
  color: var(--rp-brand-700);
  font-family: 'Cascadia Code', 'SFMono-Regular', Consolas, monospace;
  font-size: 9.8px;
  background: var(--rp-brand-50);
  border-radius: 4px;
  overflow-wrap: anywhere;
}

.network-callout ul {
  display: grid;
  gap: 4px;
  margin: 9px 0 0;
  padding: 0 0 0 16px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.55;
}

.network-config__footnote {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 16px;
  padding-top: 12px;
  color: var(--rp-muted);
  font-size: 10px;
  line-height: 1.6;
  border-top: 1px solid var(--rp-line-soft);
}

.network-config__footnote :deep(.app-icon) {
  flex: none;
  margin-top: 2px;
  color: var(--rp-brand-600);
}

.network-config__footnote p {
  margin: 0;
}

.network-guide {
  padding: 20px;
  margin-top: 0;
  animation: rp-fade-in 0.24s ease both;
}

.network-guide__head {
  max-width: 780px;
}

.network-guide__steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 11px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}

.network-guide__step {
  min-width: 0;
  padding: 14px;
  background: var(--rp-brand-50);
  border: 1px solid var(--rp-line-soft);
  border-radius: 14px;
}

.network-guide__step-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.network-guide__step-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  color: var(--rp-brand-700);
  background: #fff;
  border: 1px solid var(--rp-brand-100);
  border-radius: 10px;
}

.network-guide__step-index {
  color: var(--rp-brand-500);
  font-family: 'Cascadia Code', 'SFMono-Regular', Consolas, monospace;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.network-guide__step h3 {
  margin: 11px 0 0;
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 650;
}

.network-guide__step p {
  margin: 5px 0 0;
  color: var(--rp-muted);
  font-size: 10.8px;
  line-height: 1.65;
}

.network-guide__note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 14px;
  padding: 9px 11px;
  color: var(--rp-muted);
  font-size: 10.2px;
  line-height: 1.55;
  background: #fff;
  border: 1px solid var(--rp-line-soft);
  border-radius: 10px;
}

.network-guide__note :deep(.app-icon) {
  flex: none;
  margin-top: 2px;
  color: var(--rp-brand-600);
}

@media (max-width: 1280px) {
  .wifi-layout,
  .wired-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .wifi-list {
    max-height: 260px;
  }
}

@media (max-width: 1080px) {
  .network-facts,
  .serial-form__grid,
  .serial-session,
  .network-guide__steps {
    grid-template-columns: minmax(0, 1fr);
  }

  .network-config__head {
    flex-direction: column;
  }

  .network-target-pill {
    max-width: 100%;
  }

  .network-target__select {
    width: 100%;
  }

  .network-target__controls {
    width: 100%;
  }
}

@media (max-width: 720px) {
  .network-target {
    padding: 15px;
  }

  .network-config,
  .network-guide {
    padding: 15px;
  }

  .network-target__head {
    flex-direction: column;
  }

  .network-guide__steps {
    grid-template-columns: minmax(0, 1fr);
  }

  .wired-adapter-summary {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
