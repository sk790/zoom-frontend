import React, { useState, useRef, useEffect } from "react";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  Copy,
  Check,
  Users,
  AlertCircle,
} from "lucide-react";

const LiveLearningPlatform = () => {
  const [userRole, setUserRole] = useState(null);
  const [meetingId, setMeetingId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [isInMeeting, setIsInMeeting] = useState(false);
  const [isVideoOn, setIsVideoOn] = useState(true);
  const [isAudioOn, setIsAudioOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [remoteVideoEnabled, setRemoteVideoEnabled] = useState(true);
  const [remoteAudioEnabled, setRemoteAudioEnabled] = useState(true);
  const [isRemoteConnected, setIsRemoteConnected] = useState(false);
  const [isRemoteScreenSharing, setIsRemoteScreenSharing] = useState(false); // Track remote screen share
  const [connectionStatus, setConnectionStatus] = useState("Initializing...");
  const [serverUrl, setServerUrl] = useState("https://zoom-backend-6wfm.onrender.com");
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false); // For focus mode

  // Sync video streams when switching modes or when streams update
  useEffect(() => {
    if (isFocusMode) {
      console.log("🎯 Entering focus mode, syncing streams...");

      // Sync local stream to focus mode ref
      if (localVideoFocusRef.current && localStream.current) {
        console.log("✅ Syncing local stream to focus mode");
        localVideoFocusRef.current.srcObject = localStream.current;
      }

      // Sync remote stream to focus mode ref
      if (remoteVideoFocusRef.current && remoteStream.current) {
        console.log("✅ Syncing remote stream to focus mode");
        remoteVideoFocusRef.current.srcObject = remoteStream.current;
      } else {
        console.warn("⚠️ Remote video stream not available yet");
      }
    } else {
      console.log("↩️ Exiting focus mode, restoring normal view...");

      // Restore streams to normal mode refs
      if (localVideoRef.current && localStream.current) {
        console.log("✅ Restoring local stream to normal mode");
        localVideoRef.current.srcObject = localStream.current;
      }

      if (remoteVideoRef.current && remoteStream.current) {
        console.log("✅ Restoring remote stream to normal mode");
        remoteVideoRef.current.srcObject = remoteStream.current;
      }
    }
  }, [isFocusMode, isRemoteConnected]);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const screenShareRef = useRef(null);
  const localStream = useRef(null);
  const screenStream = useRef(null);
  const remoteStream = useRef(null); // Store remote stream
  const peerConnection = useRef(null);
  const ws = useRef(null);
  const reconnectTimeout = useRef(null);
  const currentMeetingId = useRef(null);

  // Separate refs for focus mode to avoid re-rendering issues
  const localVideoFocusRef = useRef(null);
  const remoteVideoFocusRef = useRef(null); // Store current meeting ID

  // WebRTC Configuration with STUN servers
  const rtcConfig = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
      { urls: "stun:stun3.l.google.com:19302" },
      { urls: "stun:stun4.l.google.com:19302" },
    ],
  };

  const generateMeetingId = () => {
    return "MTG-" + Math.random().toString(36).substr(2, 9).toUpperCase();
  };

  const generateStudentId = () => {
    return "STU-" + Math.random().toString(36).substr(2, 9).toUpperCase();
  };

  const copyMeetingId = () => {
    navigator.clipboard.writeText(meetingId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const connectSignalingServer = (currentMeetingId) => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      console.log("Already connected to signaling server");
      return;
    }

    const useMeetingId = currentMeetingId || meetingId;
    console.log(
      "🔌 Connecting to signaling server with meeting ID:",
      useMeetingId
    );

    try {
      console.log("Connecting to signaling server:", serverUrl);
      setConnectionStatus("Connecting to server...");

      ws.current = new WebSocket(serverUrl);

      ws.current.onopen = () => {
        console.log("🎉 Connected to signaling server");
        setConnectionStatus("Connected to server");

        // Join the meeting with correct ID
        console.log("📤 Sending join signal for meeting:", useMeetingId);
        sendSignal(
          {
            type: "join",
            meetingId: useMeetingId,
            role: userRole,
            studentId: userRole === "student" ? studentId : null,
          },
          useMeetingId
        ); // Pass as forceMeetingId too
      };

      ws.current.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);
          console.log("📨 Received signal:", data.type, data);

          switch (data.type) {
            case "welcome":
              console.log("✅ Connected to server:", data.message);
              break;

            case "joined":
              console.log("✅ Successfully joined meeting");
              console.log("Participant count:", data.participantCount);
              setConnectionStatus(
                `In meeting (${data.participantCount} participant${
                  data.participantCount > 1 ? "s" : ""
                })`
              );

              // If we should initiate (teacher and 2+ participants)
              if (data.shouldInitiate) {
                console.log("🎬 Initiating WebRTC connection as teacher");
                setTimeout(() => createOffer(), 1500);
              }
              break;

            case "ready-to-connect":
              console.log("🚀 Ready to connect signal received");
              setConnectionStatus("Establishing connection...");

              // Teacher creates offer when ready
              if (userRole === "teacher") {
                console.log("👨‍🏫 Teacher creating offer");
                setTimeout(() => createOffer(), 1000);
              }
              break;

            case "participant-joined":
              console.log("👤 Remote participant joined");
              console.log("Total participants:", data.participantCount);
              setConnectionStatus("Participant joined, connecting...");

              // Teacher creates offer when student joins
              if (userRole === "teacher" && data.participantCount >= 2) {
                console.log("👨‍🏫 Teacher initiating connection");
                setTimeout(() => createOffer(), 1500);
              }
              break;

            case "offer":
              console.log("📩 Received offer from remote");
              setConnectionStatus("Received offer, creating answer...");
              await handleOffer(data.offer);
              break;

            case "answer":
              console.log("📩 Received answer from remote");
              setConnectionStatus("Received answer, connecting...");
              await handleAnswer(data.answer);
              break;

            case "ice-candidate":
              console.log("🧊 Received ICE candidate");
              await handleIceCandidate(data.candidate);
              break;

            case "control":
              console.log("Received control update");
              setRemoteVideoEnabled(data.videoEnabled);
              setRemoteAudioEnabled(data.audioEnabled);
              break;

            case "participant-left":
              console.log("Remote participant left");
              setIsRemoteConnected(false);
              setConnectionStatus("Participant left");
              if (peerConnection.current) {
                peerConnection.current.close();
                peerConnection.current = null;
              }
              if (remoteVideoRef.current) {
                remoteVideoRef.current.srcObject = null;
              }
              break;
          }
        } catch (err) {
          console.error("Error handling message:", err);
        }
      };

      ws.current.onerror = (error) => {
        console.error("WebSocket error:", error);
        setConnectionStatus("Connection error - Check server");
      };

      ws.current.onclose = () => {
        console.log("Disconnected from signaling server");
        setConnectionStatus("Disconnected from server");

        // Attempt to reconnect after 3 seconds if still in meeting
        if (isInMeeting) {
          reconnectTimeout.current = setTimeout(() => {
            console.log("Attempting to reconnect...");
            connectSignalingServer();
          }, 3000);
        }
      };
    } catch (err) {
      console.error("Error connecting to signaling server:", err);
      setConnectionStatus("Failed to connect - Check server URL");
    }
  };

  const sendSignal = (data, forceMeetingId = null) => {
    // Use forceMeetingId, then ref, then data, then state
    const finalMeetingId =
      forceMeetingId || currentMeetingId.current || data.meetingId || meetingId;
    const finalData = { ...data, meetingId: finalMeetingId };

    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify(finalData));
      console.log(
        "📤 Sent signal:",
        finalData.type,
        "to meeting:",
        finalMeetingId
      );
    } else {
      console.error(
        "❌ WebSocket not connected! State:",
        ws.current?.readyState
      );
      console.error("Cannot send:", finalData.type);
    }
  };

  const createPeerConnection = () => {
    if (peerConnection.current) {
      console.log("⚠️ Peer connection already exists");
      return;
    }

    console.log("🔧 Creating new peer connection");
    peerConnection.current = new RTCPeerConnection(rtcConfig);

    // Add local stream tracks
    if (localStream.current) {
      localStream.current.getTracks().forEach((track) => {
        peerConnection.current.addTrack(track, localStream.current);
        console.log("➕ Added local track:", track.kind);
      });
    } else {
      console.warn("⚠️ No local stream available to add");
    }

    // Handle incoming tracks
    peerConnection.current.ontrack = (event) => {
      console.log("🎥 Received remote track:", event.track.kind);
      if (event.streams[0]) {
        console.log("📺 Setting remote video stream");
        remoteStream.current = event.streams[0]; // Store in ref

        // Set to both video elements
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = event.streams[0];
        }
        if (remoteVideoFocusRef.current) {
          remoteVideoFocusRef.current.srcObject = event.streams[0];
        }

        setIsRemoteConnected(true);
        setConnectionStatus("Connected - Video streaming");
      }
    };

    // Handle ICE candidates
    peerConnection.current.onicecandidate = (event) => {
      if (event.candidate) {
        console.log("🧊 New ICE candidate, sending to remote");
        sendSignal({
          type: "ice-candidate",
          meetingId: meetingId,
          role: userRole,
          candidate: event.candidate,
        });
      } else {
        console.log("🧊 All ICE candidates sent");
      }
    };

    // Handle ICE connection state
    peerConnection.current.oniceconnectionstatechange = () => {
      const state = peerConnection.current.iceConnectionState;
      console.log("🧊 ICE connection state:", state);

      switch (state) {
        case "checking":
          setConnectionStatus("Checking connection...");
          break;
        case "connected":
        case "completed":
          setIsRemoteConnected(true);
          setConnectionStatus("Connected");
          console.log("✅ ICE connection established!");
          break;
        case "disconnected":
          setConnectionStatus("Connection interrupted");
          console.warn("⚠️ ICE disconnected");
          break;
        case "failed":
          setConnectionStatus("Connection failed");
          setIsRemoteConnected(false);
          console.error("❌ ICE connection failed");
          break;
        case "closed":
          setIsRemoteConnected(false);
          setConnectionStatus("Connection closed");
          console.log("🔒 ICE connection closed");
          break;
      }
    };

    // Handle connection state
    peerConnection.current.onconnectionstatechange = () => {
      const state = peerConnection.current.connectionState;
      console.log("🔗 Connection state:", state);
    };

    // Handle signaling state
    peerConnection.current.onsignalingstatechange = () => {
      const state = peerConnection.current.signalingState;
      console.log("📡 Signaling state:", state);
    };

    console.log("✅ Peer connection created successfully");
  };

  const createOffer = async () => {
    try {
      console.log("🎬 Creating offer...");
      console.log("Current meeting ID:", currentMeetingId.current);

      if (!currentMeetingId.current) {
        console.error("❌ No meeting ID available!");
        return;
      }

      if (!peerConnection.current) {
        console.log("Creating peer connection first...");
        createPeerConnection();
      }

      if (!localStream.current) {
        console.error("❌ No local stream available!");
        return;
      }

      setConnectionStatus("Creating offer...");

      const offer = await peerConnection.current.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });

      console.log("📝 Offer created:", offer.type);
      await peerConnection.current.setLocalDescription(offer);
      console.log("✅ Local description set");

      console.log("📤 Sending offer to meeting:", currentMeetingId.current);
      sendSignal({
        type: "offer",
        meetingId: currentMeetingId.current,
        role: userRole,
        offer: offer,
      });

      console.log("✅ Offer sent successfully");
      setConnectionStatus("Offer sent, waiting for answer...");
    } catch (err) {
      console.error("❌ Error creating offer:", err);
      setConnectionStatus("Error creating connection");
    }
  };

  const handleOffer = async (offer) => {
    try {
      console.log("📥 Handling incoming offer...");
      console.log("Offer type:", offer.type);
      console.log("Current meeting ID:", currentMeetingId.current);

      if (!currentMeetingId.current) {
        console.error("❌ No meeting ID available!");
        return;
      }

      if (!localStream.current) {
        console.error("❌ No local stream available!");
        return;
      }

      if (!peerConnection.current) {
        console.log("🔧 Creating peer connection for answer");
        createPeerConnection();
      }

      console.log("📝 Setting remote description");
      await peerConnection.current.setRemoteDescription(
        new RTCSessionDescription(offer)
      );
      console.log("✅ Remote description set");

      console.log("📝 Creating answer");
      const answer = await peerConnection.current.createAnswer();
      console.log("📝 Answer created:", answer.type);

      console.log("📝 Setting local description");
      await peerConnection.current.setLocalDescription(answer);
      console.log("✅ Local description set");

      console.log("📤 Sending answer to meeting:", currentMeetingId.current);
      sendSignal({
        type: "answer",
        meetingId: currentMeetingId.current,
        role: userRole,
        answer: answer,
      });

      console.log("✅ Answer sent successfully");
      setConnectionStatus("Answer sent, establishing connection...");
    } catch (err) {
      console.error("❌ Error handling offer:", err);
      console.error("Error details:", err.message);
      setConnectionStatus("Error handling connection");
    }
  };

  const handleAnswer = async (answer) => {
    try {
      console.log("📥 Handling incoming answer...");
      console.log("Answer type:", answer.type);

      if (!peerConnection.current) {
        console.error("❌ No peer connection exists!");
        return;
      }

      console.log(
        "Current signaling state:",
        peerConnection.current.signalingState
      );

      if (peerConnection.current.signalingState === "stable") {
        console.log("⚠️ Already in stable state, ignoring answer");
        return;
      }

      console.log("📝 Setting remote description with answer");
      await peerConnection.current.setRemoteDescription(
        new RTCSessionDescription(answer)
      );

      console.log("✅ Answer processed successfully");
      console.log(
        "New signaling state:",
        peerConnection.current.signalingState
      );
      setConnectionStatus("Connection established, waiting for media...");
    } catch (err) {
      console.error("❌ Error handling answer:", err);
      console.error("Signaling state:", peerConnection.current?.signalingState);
      console.error("Error message:", err.message);
    }
  };

  const handleIceCandidate = async (candidate) => {
    try {
      if (!peerConnection.current) {
        console.log("⚠️ No peer connection for ICE candidate, ignoring");
        return;
      }

      if (!peerConnection.current.remoteDescription) {
        console.log("⚠️ No remote description yet, queuing ICE candidate");
        // Could queue here, but for simplicity we'll skip
        return;
      }

      console.log("🧊 Adding ICE candidate");
      await peerConnection.current.addIceCandidate(
        new RTCIceCandidate(candidate)
      );
      console.log("✅ ICE candidate added successfully");
    } catch (err) {
      // ICE candidate errors are often non-critical
      console.warn(
        "⚠️ Error adding ICE candidate (non-critical):",
        err.message
      );
    }
  };

  const startLocalVideo = async (currentMeetingId) => {
    try {
      console.log("📹 Requesting media devices...");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      localStream.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      console.log("✅ Local video started");

      // Connect to signaling server with correct meeting ID
      connectSignalingServer(currentMeetingId);
    } catch (err) {
      console.error("❌ Error accessing media devices:", err);
      setConnectionStatus("Camera/microphone access denied");
      alert(
        "Could not access camera/microphone. Please check permissions and try again."
      );
    }
  };

  const toggleVideo = () => {
    if (localStream.current) {
      const videoTrack = localStream.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOn(videoTrack.enabled);

        sendSignal({
          type: "control",
          meetingId: meetingId,
          videoEnabled: videoTrack.enabled,
          audioEnabled: isAudioOn,
        });
      }
    }
  };

  const toggleAudio = () => {
    if (localStream.current) {
      const audioTrack = localStream.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsAudioOn(audioTrack.enabled);

        sendSignal({
          type: "control",
          meetingId: meetingId,
          videoEnabled: isVideoOn,
          audioEnabled: audioTrack.enabled,
        });
      }
    }
  };

  const startScreenShare = async () => {
    try {
      console.log("🖥️ Starting screen share...");
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: "always",
          displaySurface: "monitor",
        },
        audio: true,
      });

      screenStream.current = stream;
      if (screenShareRef.current) {
        screenShareRef.current.srcObject = stream;
      }
      setIsScreenSharing(true);

      console.log("📤 Notifying remote about screen share");
      // Notify remote participant about screen sharing
      sendSignal({
        type: "control",
        meetingId: currentMeetingId.current,
        role: userRole,
        videoEnabled: isVideoOn,
        audioEnabled: isAudioOn,
        screenSharing: true,
      });

      // Replace video track in peer connection
      if (peerConnection.current) {
        const videoTrack = stream.getVideoTracks()[0];
        const sender = peerConnection.current
          .getSenders()
          .find((s) => s.track && s.track.kind === "video");
        if (sender) {
          await sender.replaceTrack(videoTrack);
          console.log("✅ Screen sharing track replaced in peer connection");
        }
      }

      stream.getVideoTracks()[0].onended = () => {
        console.log("🛑 Screen share ended by user");
        stopScreenShare();
      };
    } catch (err) {
      console.error("❌ Error sharing screen:", err);
      if (err.name === "NotAllowedError") {
        alert("Screen sharing permission denied. Please allow screen sharing.");
      } else {
        alert("Could not start screen sharing. Please try again.");
      }
    }
  };

  const stopScreenShare = async () => {
    console.log("🛑 Stopping screen share...");

    if (screenStream.current) {
      screenStream.current.getTracks().forEach((track) => track.stop());
      screenStream.current = null;
      if (screenShareRef.current) {
        screenShareRef.current.srcObject = null;
      }
    }
    setIsScreenSharing(false);

    console.log("📤 Notifying remote that screen share stopped");
    // Notify remote participant
    sendSignal({
      type: "control",
      meetingId: currentMeetingId.current,
      role: userRole,
      videoEnabled: isVideoOn,
      audioEnabled: isAudioOn,
      screenSharing: false,
    });

    // Restore camera track
    if (peerConnection.current && localStream.current) {
      const videoTrack = localStream.current.getVideoTracks()[0];
      const sender = peerConnection.current
        .getSenders()
        .find((s) => s.track && s.track.kind === "video");
      if (sender && videoTrack) {
        await sender.replaceTrack(videoTrack);
        console.log("✅ Camera track restored in peer connection");
      }
    }
  };

  const startMeeting = () => {
    const newMeetingId = generateMeetingId();
    console.log("🆕 Generated Meeting ID:", newMeetingId);
    currentMeetingId.current = newMeetingId; // Store in ref immediately
    setMeetingId(newMeetingId);
    setIsInMeeting(true);

    // Wait for state to update before starting video
    setTimeout(() => {
      console.log("📹 Starting local video with meeting ID:", newMeetingId);
      startLocalVideo(newMeetingId);
    }, 100);
  };

  const joinMeeting = () => {
    if (!meetingId || meetingId.trim() === "") {
      alert("Please enter Meeting ID");
      return;
    }
    if (!studentId || studentId.trim() === "") {
      alert("Please enter Student ID");
      return;
    }

    console.log("👨‍🎓 Joining meeting:", meetingId);
    currentMeetingId.current = meetingId; // Store in ref
    setIsInMeeting(true);

    setTimeout(() => {
      console.log("📹 Starting local video with meeting ID:", meetingId);
      startLocalVideo(meetingId);
    }, 100);
  };

  const leaveMeeting = () => {
    console.log("Leaving meeting...");

    // Send leave signal
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      sendSignal({
        type: "leave",
        meetingId: meetingId,
      });
    }

    // Clear reconnect timeout
    if (reconnectTimeout.current) {
      clearTimeout(reconnectTimeout.current);
    }

    // Close peer connection
    if (peerConnection.current) {
      peerConnection.current.close();
      peerConnection.current = null;
    }

    // Close WebSocket
    if (ws.current) {
      ws.current.close();
      ws.current = null;
    }

    // Stop all streams
    if (localStream.current) {
      localStream.current.getTracks().forEach((track) => track.stop());
      localStream.current = null;
    }
    if (screenStream.current) {
      screenStream.current.getTracks().forEach((track) => track.stop());
      screenStream.current = null;
    }

    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }

    setIsInMeeting(false);
    setIsScreenSharing(false);
    setIsRemoteConnected(false);
    setConnectionStatus("Initializing...");
    setMeetingId("");
    setStudentId("");
    setUserRole(null);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (isInMeeting) {
        leaveMeeting();
      }
    };
  }, []);

  if (!userRole) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-gray-800 mb-2">
              Live Learning Platform
            </h1>
            <p className="text-gray-600">Connect, Learn, and Grow Together</p>
          </div>

          {showServerConfig ? (
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Signaling Server URL
              </label>
              <input
                type="text"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="ws://localhost:3001"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent mb-2"
              />
              <p className="text-xs text-gray-500">
                Default: ws://localhost:3001
              </p>
              <button
                onClick={() => setShowServerConfig(false)}
                className="mt-2 text-sm text-indigo-600 hover:text-indigo-700"
              >
                ← Back
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-4 mb-4">
                <button
                  onClick={() => setUserRole("teacher")}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-4 px-6 rounded-xl transition-colors duration-200 flex items-center justify-center gap-3"
                >
                  <Users className="w-6 h-6" />
                  I'm a Teacher (Host)
                </button>

                <button
                  onClick={() => setUserRole("student")}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-4 px-6 rounded-xl transition-colors duration-200 flex items-center justify-center gap-3"
                >
                  <Video className="w-6 h-6" />
                  I'm a Student
                </button>
              </div>

              <button
                onClick={() => setShowServerConfig(true)}
                className="w-full text-sm text-gray-600 hover:text-gray-800 py-2"
              >
                Configure Server URL
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  if (!isInMeeting) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full">
          <button
            onClick={() => setUserRole(null)}
            className="mb-6 text-gray-600 hover:text-gray-800 flex items-center gap-2"
          >
            ← Back
          </button>

          {userRole === "teacher" ? (
            <div>
              <h2 className="text-2xl font-bold text-gray-800 mb-6">
                Start a Meeting
              </h2>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
                  <div className="text-sm text-blue-800">
                    <p className="font-semibold mb-1">Before starting:</p>
                    <p>
                      Make sure the signaling server is running at:{" "}
                      <code className="bg-blue-100 px-1 rounded">
                        {serverUrl}
                      </code>
                    </p>
                  </div>
                </div>
              </div>
              <button
                onClick={startMeeting}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-4 px-6 rounded-xl transition-colors duration-200"
              >
                Start New Meeting
              </button>
            </div>
          ) : (
            <div>
              <h2 className="text-2xl font-bold text-gray-800 mb-6">
                Join a Meeting
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Meeting ID
                  </label>
                  <input
                    type="text"
                    value={meetingId}
                    onChange={(e) => setMeetingId(e.target.value.toUpperCase())}
                    placeholder="MTG-XXXXXXXXX"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Your Student ID
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={studentId}
                      onChange={(e) =>
                        setStudentId(e.target.value.toUpperCase())
                      }
                      placeholder="STU-XXXXXXXXX"
                      className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    />
                    <button
                      onClick={() => setStudentId(generateStudentId())}
                      className="px-4 py-3 bg-gray-200 hover:bg-gray-300 rounded-lg text-sm font-medium"
                    >
                      Generate
                    </button>
                  </div>
                </div>

                <button
                  onClick={joinMeeting}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-4 px-6 rounded-xl transition-colors duration-200"
                >
                  Join Meeting
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col">
      <div className="bg-gray-800 border-b border-gray-700 p-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h2 className="text-white font-semibold text-lg">
              {userRole === "teacher" ? "Teaching Session" : "Learning Session"}
            </h2>
            <div className="flex items-center gap-4 mt-1">
              <p className="text-gray-400 text-sm">Meeting ID: {meetingId}</p>
              {userRole === "teacher" && (
                <button
                  onClick={copyMeetingId}
                  className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 text-sm"
                >
                  {copied ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copied ? "Copied!" : "Copy"}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              className={`w-2 h-2 rounded-full ${
                isRemoteConnected ? "bg-emerald-500" : "bg-yellow-500"
              }`}
            />
            <span className="text-gray-400 text-sm">{connectionStatus}</span>
            <button
              onClick={() => {
                console.log("=== DEBUG INFO ===");
                console.log("Meeting ID:", meetingId);
                console.log("User Role:", userRole);
                console.log("Is Remote Connected:", isRemoteConnected);
                console.log("WebSocket State:", ws.current?.readyState);
                console.log(
                  "Peer Connection State:",
                  peerConnection.current?.connectionState
                );
                console.log(
                  "ICE Connection State:",
                  peerConnection.current?.iceConnectionState
                );
                console.log(
                  "Local Stream:",
                  localStream.current ? "Active" : "None"
                );
                alert("Check console for debug info (F12)");
              }}
              className="ml-2 px-2 py-1 bg-gray-700 hover:bg-gray-600 rounded text-xs"
              title="Debug Info"
            >
              🐛
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 p-4 overflow-auto">
        <div className="max-w-7xl mx-auto h-full relative">
          {/* Focus Mode - Full Screen Remote Video */}
          {isFocusMode ? (
            <div className="h-full relative">
              {/* Main Video - Remote Participant */}
              <div className="bg-gray-800 rounded-xl overflow-hidden relative h-full">
                <video
                  ref={remoteVideoFocusRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />
                {!remoteVideoEnabled && isRemoteConnected && (
                  <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center">
                    <VideoOff className="w-16 h-16 text-gray-500 mb-2" />
                    <p className="text-gray-400">Camera is off</p>
                  </div>
                )}
                <div className="absolute top-4 right-4 bg-gray-900 bg-opacity-75 text-white px-3 py-2 rounded-lg text-sm flex items-center gap-2">
                  <button
                    onClick={() => setIsFocusMode(false)}
                    className="hover:text-emerald-400 transition-colors"
                    title="Exit focus mode"
                  >
                    Exit Focus
                  </button>
                </div>
                <div className="absolute bottom-4 left-4 bg-gray-900 bg-opacity-75 text-white px-3 py-1 rounded-lg text-sm flex items-center gap-2">
                  {userRole === "teacher" ? "Student" : "Teacher"}
                  {isRemoteConnected && !remoteAudioEnabled && (
                    <MicOff className="w-4 h-4 text-red-400" />
                  )}
                  {isRemoteScreenSharing && (
                    <Monitor className="w-4 h-4 text-emerald-400" />
                  )}
                </div>
                {!isRemoteConnected && (
                  <div className="absolute inset-0 bg-gray-900 bg-opacity-90 flex items-center justify-center">
                    <div className="text-center px-4">
                      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-500 mx-auto mb-4"></div>
                      <p className="text-white text-lg mb-2">
                        {connectionStatus}
                      </p>
                      <p className="text-gray-400 text-sm max-w-xs mb-4">
                        {userRole === "teacher"
                          ? "Share the meeting ID with your student"
                          : "Make sure you entered the correct meeting ID"}
                      </p>
                      {userRole === "teacher" && (
                        <button
                          onClick={() => {
                            console.log("🔄 Manual connection trigger");
                            createOffer();
                          }}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-sm text-white"
                        >
                          Retry Connection
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Picture-in-Picture - Local Video (Bottom Right) */}
              <div className="absolute bottom-6 right-6 w-64 aspect-video bg-gray-800 rounded-xl overflow-hidden shadow-2xl border-2 border-gray-700 hover:border-emerald-500 transition-colors z-10">
                <video
                  ref={localVideoFocusRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <div className="absolute bottom-2 left-2 bg-gray-900 bg-opacity-75 text-white px-2 py-1 rounded text-xs">
                  You ({userRole === "teacher" ? "Teacher" : studentId})
                </div>
                {!isVideoOn && (
                  <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center">
                    <VideoOff className="w-8 h-8 text-gray-500 mb-1" />
                    <p className="text-gray-400 text-xs">Camera off</p>
                  </div>
                )}
              </div>

              {/* Screen Share (if active) */}
              {isScreenSharing && (
                <div className="absolute top-6 left-6 w-80 aspect-video bg-gray-800 rounded-xl overflow-hidden shadow-2xl border-2 border-red-500">
                  <video
                    ref={screenShareRef}
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                  <div className="absolute top-2 left-2 bg-red-500 text-white px-2 py-1 rounded text-xs font-medium flex items-center gap-1">
                    <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse"></div>
                    Your Screen
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Grid Mode - Side by Side */
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 h-full">
              {isScreenSharing && (
                <div className="lg:col-span-2 bg-gray-800 rounded-xl overflow-hidden relative aspect-video">
                  <video
                    ref={screenShareRef}
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                  <div className="absolute top-4 left-4 bg-red-500 text-white px-3 py-1 rounded-full text-sm font-medium flex items-center gap-2">
                    <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
                    Screen Sharing
                  </div>
                </div>
              )}

              {/* Remote Video with Focus Button */}
              <div className="bg-gray-800 rounded-xl overflow-hidden relative aspect-video group">
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />

                {/* Focus Button - Appears on Hover */}
                {isRemoteConnected && (
                  <button
                    onClick={() => setIsFocusMode(true)}
                    className="absolute top-4 right-4 bg-gray-900 bg-opacity-75 hover:bg-opacity-100 text-white px-3 py-2 rounded-lg text-sm flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Focus on remote video"
                  >
                    <Monitor className="w-4 h-4" />
                    Focus
                  </button>
                )}

                {!remoteVideoEnabled && isRemoteConnected && (
                  <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center">
                    <VideoOff className="w-16 h-16 text-gray-500 mb-2" />
                    <p className="text-gray-400">Camera is off</p>
                  </div>
                )}
                <div className="absolute bottom-4 left-4 bg-gray-900 bg-opacity-75 text-white px-3 py-1 rounded-lg text-sm flex items-center gap-2">
                  {userRole === "teacher" ? "Student" : "Teacher"}
                  {isRemoteConnected && !remoteAudioEnabled && (
                    <MicOff className="w-4 h-4 text-red-400" />
                  )}
                  {isRemoteScreenSharing && (
                    <Monitor className="w-4 h-4 text-emerald-400" />
                  )}
                </div>
                {!isRemoteConnected && (
                  <div className="absolute inset-0 bg-gray-900 bg-opacity-90 flex items-center justify-center">
                    <div className="text-center px-4">
                      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-500 mx-auto mb-4"></div>
                      <p className="text-white text-lg mb-2">
                        {connectionStatus}
                      </p>
                      <p className="text-gray-400 text-sm max-w-xs mb-4">
                        {userRole === "teacher"
                          ? "Share the meeting ID with your student"
                          : "Make sure you entered the correct meeting ID"}
                      </p>
                      {userRole === "teacher" && (
                        <button
                          onClick={() => {
                            console.log("🔄 Manual connection trigger");
                            createOffer();
                          }}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-sm text-white"
                        >
                          Retry Connection
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Local Video */}
              <div className="bg-gray-800 rounded-xl overflow-hidden relative aspect-video">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <div className="absolute bottom-4 left-4 bg-gray-900 bg-opacity-75 text-white px-3 py-1 rounded-lg text-sm">
                  You ({userRole === "teacher" ? "Teacher" : studentId})
                </div>
                {!isVideoOn && (
                  <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center">
                    <VideoOff className="w-16 h-16 text-gray-500 mb-2" />
                    <p className="text-gray-400">Your camera is off</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-gray-800 border-t border-gray-700 p-4">
        <div className="max-w-7xl mx-auto flex items-center justify-center gap-4">
          <button
            onClick={toggleVideo}
            className={`p-4 rounded-full transition-colors ${
              isVideoOn
                ? "bg-gray-700 hover:bg-gray-600 text-white"
                : "bg-red-600 hover:bg-red-700 text-white"
            }`}
            title={isVideoOn ? "Turn off camera" : "Turn on camera"}
          >
            {isVideoOn ? (
              <Video className="w-6 h-6" />
            ) : (
              <VideoOff className="w-6 h-6" />
            )}
          </button>

          <button
            onClick={toggleAudio}
            className={`p-4 rounded-full transition-colors ${
              isAudioOn
                ? "bg-gray-700 hover:bg-gray-600 text-white"
                : "bg-red-600 hover:bg-red-700 text-white"
            }`}
            title={isAudioOn ? "Mute microphone" : "Unmute microphone"}
          >
            {isAudioOn ? (
              <Mic className="w-6 h-6" />
            ) : (
              <MicOff className="w-6 h-6" />
            )}
          </button>

          {/* Screen Share - Available for both teacher and student */}
          <button
            onClick={isScreenSharing ? stopScreenShare : startScreenShare}
            className={`p-4 rounded-full transition-colors ${
              isScreenSharing
                ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                : "bg-gray-700 hover:bg-gray-600 text-white"
            }`}
            title={isScreenSharing ? "Stop sharing" : "Share screen"}
          >
            {isScreenSharing ? (
              <MonitorOff className="w-6 h-6" />
            ) : (
              <Monitor className="w-6 h-6" />
            )}
          </button>

          <button
            onClick={leaveMeeting}
            className="p-4 rounded-full bg-red-600 hover:bg-red-700 text-white transition-colors ml-4"
            title="Leave meeting"
          >
            <Phone className="w-6 h-6 rotate-135" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default LiveLearningPlatform;
