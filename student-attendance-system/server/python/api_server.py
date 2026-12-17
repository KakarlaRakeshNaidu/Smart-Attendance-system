# Flask API for Face Recognition with MongoDB Integration
# Face embeddings are extracted via the remote HuggingFace Gradio Space:
#   https://huggingface.co/spaces/nitishsaini44/baffaloL_model
from flask import Flask, request, jsonify
import numpy as np
import base64
import hmac
import os
from datetime import datetime
from pymongo import MongoClient

# Load .env from parent directory (server/.env)
try:
    from dotenv import load_dotenv
    import pathlib
    env_path = pathlib.Path(__file__).parent.parent / '.env'
    load_dotenv(dotenv_path=env_path)
except ImportError:
    pass  # python-dotenv not installed, rely on shell environment

from models.hf_model import HFSpaceModel, FaceServiceError

app = Flask(__name__)
# Server-to-server API only (no browser CORS). Base64 images are capped at ~10 MB decoded.
app.config['MAX_CONTENT_LENGTH'] = int(os.environ.get('FACE_MAX_REQUEST_BYTES', 16 * 1024 * 1024))

# MongoDB Connection — supports both MONGODB_URI (Node.js convention) and MONGO_URI
MONGO_URI = (
    os.environ.get('MONGODB_URI') or
    os.environ.get('MONGO_URI') or
    'mongodb://localhost:27017/attendance_system'
)
client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=10000, connectTimeoutMS=10000)
db = client.get_default_database('attendance_system')
students_collection = db['students']

# Initialize HuggingFace Space model client once at startup
print("Initializing face service...")
model = HFSpaceModel()
print("Face service ready. The remote model connects when needed.")

# A face matches only when its best similarity exceeds THRESHOLD and beats the second-best
# registered student by at least MARGIN; near-ties are treated as unrecognised.
THRESHOLD = float(os.environ.get('FACE_MATCH_THRESHOLD', '0.5'))
MARGIN = float(os.environ.get('FACE_MATCH_MARGIN', '0.05'))
API_KEY = os.environ.get('FACE_API_KEY', '')
PUBLIC_PATHS = {'/api/health'}

def face_error(error):
    if isinstance(error, FaceServiceError):
        return {"message": str(error), "code": error.code}
    return {"message": "Face service request failed. Check the service configuration.", "code": "FACE_SERVICE"}


@app.before_request
def authenticate():
    """Every endpoint except the liveness probe requires the shared backend key.
    Without FACE_API_KEY only loopback callers (local development) are accepted."""
    if request.path in PUBLIC_PATHS:
        return None
    if API_KEY:
        supplied = request.headers.get('X-Face-Api-Key', '')
        if not hmac.compare_digest(supplied.encode(), API_KEY.encode()):
            return jsonify(success=False, code="FACE_AUTH", message="Face service authentication failed."), 401
    elif request.remote_addr not in ('127.0.0.1', '::1'):
        return jsonify(success=False, code="FACE_AUTH", message="Set FACE_API_KEY to allow non-local access."), 403
    return None


@app.errorhandler(413)
def too_large(_error):
    return jsonify(success=False, message="Image is too large. Use an image under 10 MB."), 413


def best_match(similarities):
    """Return (index, score) for an unambiguous best match, or (None, score)."""
    best_idx = int(np.argmax(similarities))
    best_score = float(similarities[best_idx])
    if best_score <= THRESHOLD:
        return None, best_score
    if len(similarities) > 1:
        second = float(np.partition(similarities, -2)[-2])
        if best_score - second < MARGIN:
            return None, best_score
    return best_idx, best_score


@app.before_request
def validate_body():
    if request.method == 'POST':
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify(success=False, message="Provide a JSON object."), 400
        for key in ['studentId', 'name', 'image']:
            if key in data and not isinstance(data[key], str):
                return jsonify(success=False, message=f"{key} must be text."), 400


def cosine_similarity(a, b):
    """Calculate cosine similarity between two vectors"""
    a = np.array(a)
    b = np.array(b)
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)))

def decode_base64_to_bytes(base64_string):
    """Convert base64 string to raw image bytes"""
    try:
        if not base64_string:
            return None

        # Remove data URL prefix if present
        if ',' in base64_string:
            base64_string = base64_string.split(',')[1]

        # Clean up the base64 string (remove whitespace)
        base64_string = base64_string.strip().replace('\n', '').replace('\r', '').replace(' ', '')

        # Add padding if needed
        padding = 4 - len(base64_string) % 4
        if padding != 4:
            base64_string += '=' * padding

        img_bytes = base64.b64decode(base64_string)

        if len(img_bytes) == 0:
            return None

        return img_bytes
    except Exception:
        return None

def get_all_students_with_embeddings(candidate_ids=None):
    """Get all students who have face embeddings registered"""
    # Fetch all students and filter in Python (simpler and more reliable)
    students = students_collection.find({} if candidate_ids is None else {"studentId": {"$in": candidate_ids}}, {"studentId": 1, "name": 1, "faceEmbedding": 1})

    result = {}
    for student in students:
        embedding = student.get('faceEmbedding')
        if isinstance(embedding, list) and len(embedding) == 512 and np.isfinite(embedding).all() and np.linalg.norm(embedding) > 0:
            result[student['studentId']] = {
                "name": student['name'],
                "embedding": np.array(embedding)
            }
    return result

@app.route('/api/health', methods=['GET'])
def health_check():
    """Lightweight health check - just confirms Flask + HF Space client are running"""
    return jsonify({
        "success": True,
        "message": "Face recognition API is running",
        "model": "HuggingFace Space (nitishsaini44/baffaloL_model)",
        "modelConnected": model.client is not None
    })

@app.route('/api/health/full', methods=['GET'])
def health_check_full():
    """Full health check including MongoDB connection"""
    try:
        client.admin.command('ping')
        students_with_embeddings = get_all_students_with_embeddings()
        student_count = len(students_with_embeddings)
        return jsonify({
            "success": True,
            "message": "Face recognition API is running",
            "database": "MongoDB connected",
            "registeredFaces": student_count
        })
    except Exception:
        return jsonify({
            "success": False,
            "message": "API running but database unavailable"
        }), 503

@app.route('/api/add-student', methods=['POST'])
def add_student():
    """Add face embedding to existing student in MongoDB"""
    try:
        data = request.json
        student_id = data.get('studentId')
        name = data.get('name')
        image_base64 = data.get('image')

        if not student_id or not image_base64:
            return jsonify({
                "success": False,
                "message": "Missing required fields: studentId, image"
            }), 400

        # Decode image to bytes
        img_bytes = decode_base64_to_bytes(image_base64)
        if img_bytes is None:
            return jsonify({
                "success": False,
                "message": "Invalid image data"
            }), 400

        # Get face embeddings from HuggingFace Space
        faces = model.get_faces(img_bytes)

        if len(faces) == 0:
            return jsonify({
                "success": False,
                "message": "No face detected in the image"
            }), 400

        if len(faces) > 1:
            return jsonify({
                "success": False,
                "message": "Multiple faces detected. Please provide an image with a single face."
            }), 400

        # Get embedding (numpy array → list for MongoDB storage)
        embedding = faces[0]["embedding"].tolist()

        # Update student in MongoDB with face embedding
        result = students_collection.update_one(
            {"studentId": student_id},
            {"$set": {"faceEmbedding": embedding, "updatedAt": datetime.utcnow()}}
        )

        if result.matched_count == 0:
            return jsonify({
                "success": False,
                "message": "Student not found in database"
            }), 404

        return jsonify({
            "success": True,
            "message": "Face registered successfully",
            "embedding": embedding
        })

    except Exception as e:
        return jsonify({
            "success": False,
            **face_error(e)
        }), 503 if isinstance(e, FaceServiceError) else 500

@app.route('/api/remove-student', methods=['POST'])
def remove_student():
    """Remove face embedding from a student in MongoDB"""
    try:
        data = request.json
        student_id = data.get('studentId')

        if not student_id:
            return jsonify({
                "success": False,
                "message": "Missing studentId"
            }), 400

        # Remove face embedding from student
        result = students_collection.update_one(
            {"studentId": student_id},
            {"$set": {"faceEmbedding": [], "updatedAt": datetime.utcnow()}}
        )

        if result.matched_count == 0:
            return jsonify({
                "success": False,
                "message": "Student not found"
            }), 404

        return jsonify({
            "success": True,
            "message": f"Face data removed for student {student_id}"
        })

    except Exception as e:
        return jsonify({
            "success": False,
            **face_error(e)
        }), 503 if isinstance(e, FaceServiceError) else 500

@app.route('/api/recognize', methods=['POST'])
def recognize_face():
    """Recognize face and return matched student"""
    try:
        data = request.json
        image_base64 = data.get('image')

        if not image_base64:
            return jsonify({
                "success": False,
                "message": "Missing image"
            }), 400

        # Decode image to bytes
        img_bytes = decode_base64_to_bytes(image_base64)
        if img_bytes is None:
            return jsonify({
                "success": False,
                "message": "Invalid image data"
            }), 400

        # Load students with embeddings from MongoDB
        candidates = data.get('candidateIds')
        if candidates is not None and (not isinstance(candidates, list) or len(candidates) > 10000 or any(not isinstance(x, str) for x in candidates)):
            return jsonify(success=False, message="Invalid candidate list"), 400
        if candidates == []:
            return jsonify(success=False, message="No eligible session candidates"), 400
        students_db = get_all_students_with_embeddings() if candidates is None else get_all_students_with_embeddings(candidates)

        if len(students_db) == 0:
            return jsonify({
                "success": False,
                "message": "No students with registered faces"
            }), 400

        # Get face embeddings from HuggingFace Space
        faces = model.get_faces(img_bytes)

        if len(faces) == 0:
            return jsonify({
                "success": False,
                "message": "No face detected"
            }), 400

        # ===== VECTORIZED COMPARISON =====
        # Pre-build arrays for batch processing
        student_ids = list(students_db.keys())
        student_names = [students_db[sid]["name"] for sid in student_ids]

        # Stack all registered embeddings: Shape (num_students, D)
        registered_embeddings = np.vstack([students_db[sid]["embedding"] for sid in student_ids])
        registered_norms = np.linalg.norm(registered_embeddings, axis=1, keepdims=True)
        registered_normalized = registered_embeddings / registered_norms

        recognized_students = []

        for face in faces:
            # Normalize face embedding
            face_emb = face["embedding"].reshape(1, -1)
            face_norm = np.linalg.norm(face_emb)
            face_normalized = face_emb / face_norm

            # Compute all similarities at once via matrix multiplication
            similarities = np.dot(face_normalized, registered_normalized.T).flatten()

            best_idx, best_score = best_match(similarities)
            if best_idx is not None and all(r["studentId"] != student_ids[best_idx] for r in recognized_students):
                recognized_students.append({
                    "studentId": student_ids[best_idx],
                    "name": student_names[best_idx],
                    "confidence": best_score
                })

        if len(recognized_students) == 0:
            return jsonify({
                "success": False,
                "message": "Face not recognized"
            }), 400

        return jsonify({
            "success": True,
            "message": "Face(s) recognized",
            "students": recognized_students
        })

    except Exception as e:
        return jsonify({
            "success": False,
            **face_error(e)
        }), 503 if isinstance(e, FaceServiceError) else 500

@app.route('/api/recognize-multiple', methods=['POST'])
def recognize_multiple_faces():
    """Recognize multiple faces from a single image for classroom attendance"""
    try:
        data = request.json
        image_base64 = data.get('image')

        if not image_base64:
            return jsonify({
                "success": False,
                "message": "Missing image"
            }), 400

        # Decode image to bytes
        img_bytes = decode_base64_to_bytes(image_base64)
        if img_bytes is None:
            return jsonify({
                "success": False,
                "message": "Invalid image data"
            }), 400

        # Load students with embeddings from MongoDB
        candidates = data.get('candidateIds')
        if candidates is not None and (not isinstance(candidates, list) or len(candidates) > 10000 or any(not isinstance(x, str) for x in candidates)):
            return jsonify(success=False, message="Invalid candidate list"), 400
        if candidates == []:
            return jsonify(success=False, message="No eligible session candidates"), 400
        students_db = get_all_students_with_embeddings() if candidates is None else get_all_students_with_embeddings(candidates)

        if len(students_db) == 0:
            return jsonify({
                "success": False,
                "message": "No students with registered faces"
            }), 400

        # Get all face embeddings from HuggingFace Space
        faces = model.get_faces(img_bytes)

        if len(faces) == 0:
            return jsonify({
                "success": False,
                "message": "No faces detected in the image"
            }), 400

        # ===== VECTORIZED PARALLEL COMPARISON =====
        # Pre-build arrays for batch processing (much faster than nested loops)
        student_ids = list(students_db.keys())
        student_names = [students_db[sid]["name"] for sid in student_ids]

        # Stack all registered embeddings into a matrix: Shape (num_students, D)
        registered_embeddings = np.vstack([students_db[sid]["embedding"] for sid in student_ids])
        # Normalize registered embeddings once (for cosine similarity)
        registered_norms = np.linalg.norm(registered_embeddings, axis=1, keepdims=True)
        registered_normalized = registered_embeddings / registered_norms

        # Stack all detected face embeddings into a matrix: Shape (num_faces, D)
        face_embeddings = np.vstack([face["embedding"] for face in faces])
        # Normalize face embeddings
        face_norms = np.linalg.norm(face_embeddings, axis=1, keepdims=True)
        face_normalized = face_embeddings / face_norms

        # Compute ALL similarities in one matrix multiplication: Shape (num_faces, num_students)
        # This is the parallel operation — all comparisons happen simultaneously via BLAS
        similarity_matrix = np.dot(face_normalized, registered_normalized.T)

        # Find the unambiguous best match for each face
        recognized = []
        unrecognized_count = 0

        for row in similarity_matrix:
            best_idx, score = best_match(row)
            if best_idx is not None:
                recognized.append({
                    "studentId": student_ids[best_idx],
                    "name": student_names[best_idx],
                    "confidence": score
                })
            else:
                unrecognized_count += 1

        # Remove duplicates (same student detected multiple times) - keep highest confidence
        seen = {}
        for student in recognized:
            sid = student["studentId"]
            if sid not in seen or student["confidence"] > seen[sid]["confidence"]:
                seen[sid] = student
        unique_recognized = list(seen.values())

        return jsonify({
            "success": True,
            "message": f"Detected {len(faces)} faces, recognized {len(unique_recognized)} students",
            "totalFaces": len(faces),
            "recognizedStudents": unique_recognized,
            "unrecognizedCount": unrecognized_count
        })

    except Exception as e:
        return jsonify({
            "success": False,
            **face_error(e)
        }), 503 if isinstance(e, FaceServiceError) else 500

@app.route('/api/get-embedding', methods=['POST'])
def get_embedding():
    """Get face embedding from an image without saving"""
    try:
        data = request.json
        image_base64 = data.get('image')

        if not image_base64:
            return jsonify({
                "success": False,
                "message": "Missing image"
            }), 400

        # Decode image to bytes
        img_bytes = decode_base64_to_bytes(image_base64)
        if img_bytes is None:
            return jsonify({
                "success": False,
                "message": "Invalid image data"
            }), 400

        # Get face embeddings from HuggingFace Space
        faces = model.get_faces(img_bytes)

        if len(faces) == 0:
            return jsonify({
                "success": False,
                "message": "No face detected"
            }), 400

        if len(faces) > 1:
            return jsonify({
                "success": False,
                "message": "Multiple faces detected"
            }), 400

        embedding = faces[0]["embedding"].tolist()

        return jsonify({
            "success": True,
            "message": "Face embedding extracted",
            "embedding": embedding
        })

    except Exception as e:
        return jsonify({
            "success": False,
            **face_error(e)
        }), 503 if isinstance(e, FaceServiceError) else 500

@app.route('/api/registered-count', methods=['GET'])
def get_registered_count():
    """Get count of students with registered face embeddings"""
    try:
        count = students_collection.count_documents({"faceEmbedding": {"$exists": True, "$ne": []}})
        return jsonify({
            "success": True,
            "count": count
        })
    except Exception as e:
        return jsonify({
            "success": False,
            **face_error(e)
        }), 503 if isinstance(e, FaceServiceError) else 500

if __name__ == '__main__':
    print("MongoDB configuration loaded.")
    print("Starting Face Recognition API on port 5001...")
    app.run(host='0.0.0.0', port=5001, debug=False)
